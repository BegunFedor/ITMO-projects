//
// Console input and output, to the uart.
// Reads are line at a time.
// Implements special input characters:
//   newline -- end of line
//   control-h -- backspace
//   control-u -- kill line
//   control-d -- end of file
//   control-p -- print process list
// Line editing (like a small readline): arrows left/right, Home/End,
// Delete, up/down = history, Ctrl-A/E/B/F/K/W/N, Ctrl+arrows = by word.
//

#include <stdarg.h>

#include "types.h"
#include "param.h"
#include "spinlock.h"
#include "sleeplock.h"
#include "fs.h"
#include "file.h"
#include "memlayout.h"
#include "riscv.h"
#include "defs.h"
#include "proc.h"

#define BACKSPACE 0x100       // erase the last output character
#define C(x)      ((x) - '@') // Control-x

//
// send one character to the uart, but don't use
// interrupts or sleep(). safe to be called from
// interrupts, e.g. by printk and to echo input
// characters.
//
void
consputc(int c)
{
  if (c == BACKSPACE) {
    // if the user typed backspace, overwrite with a space.
    uartputc_sync('\b');
    uartputc_sync(' ');
    uartputc_sync('\b');
  } else {
    uartputc_sync(c);
  }
}

#define INPUT_BUF_SIZE 128
#define HISTSIZE       16 // how many past lines the up arrow can reach

struct {
  struct spinlock lock;

  // input circular buffer: finished lines waiting for consoleread()
  char buf[INPUT_BUF_SIZE];
  uint r; // Read index
  uint w; // Write index
  uint e; // Edit index

  // the line being typed right now, and the cursor inside it
  char line[INPUT_BUF_SIZE];
  int len; // number of characters in line[]
  int pos; // cursor: 0 .. len

  // parser for escape sequences sent by arrow keys etc.
  int esc;    // 0 none, 1 after ESC, 2 inside "ESC [", 3 after "ESC O"
  int par[2]; // numbers inside "ESC [ n ; m X"
  int npar;   // index of the number being read

  // history of finished lines (ring buffer, newest at hnext - 1)
  char hist[HISTSIZE][INPUT_BUF_SIZE];
  int hlen[HISTSIZE];
  int hcount; // how many entries are valid
  int hnext;  // where the next line will be stored
  int hsel;   // 0 = typing a new line, k = showing k-th newest entry
  char draft[INPUT_BUF_SIZE]; // the new line, saved while browsing history
  int draftlen;
} cons;

// ---- line editing helpers (cons.lock must be held) ----
// The terminal only knows '\b' (cursor one step left) and plain
// characters, so every edit is "move left, reprint the tail, move back".

static void
putback(int n)
{
  while (n-- > 0)
    consputc('\b');
}

static void
putrange(int from, int to)
{
  for (int i = from; i < to; i++)
    consputc(cons.line[i]);
}

static void
putspaces(int n)
{
  while (n-- > 0)
    consputc(' ');
}

static void
ed_insert(int c)
{
  if (cons.len >= INPUT_BUF_SIZE - 1)
    return;
  memmove(&cons.line[cons.pos + 1], &cons.line[cons.pos], cons.len - cons.pos);
  cons.line[cons.pos] = c;
  cons.len++;
  cons.pos++;
  putrange(cons.pos - 1, cons.len);
  putback(cons.len - cons.pos);
}

static void
ed_backspace(void)
{
  if (cons.pos == 0)
    return;
  memmove(&cons.line[cons.pos - 1], &cons.line[cons.pos], cons.len - cons.pos);
  cons.pos--;
  cons.len--;
  consputc('\b');
  putrange(cons.pos, cons.len);
  consputc(' ');
  putback(cons.len - cons.pos + 1);
}

static void
ed_delete(void)
{
  if (cons.pos == cons.len)
    return;
  memmove(&cons.line[cons.pos], &cons.line[cons.pos + 1],
          cons.len - cons.pos - 1);
  cons.len--;
  putrange(cons.pos, cons.len);
  consputc(' ');
  putback(cons.len - cons.pos + 1);
}

static void
ed_left(void)
{
  if (cons.pos > 0) {
    cons.pos--;
    consputc('\b');
  }
}

static void
ed_right(void)
{
  if (cons.pos < cons.len)
    consputc(cons.line[cons.pos++]);
}

static void
ed_home(void)
{
  putback(cons.pos);
  cons.pos = 0;
}

static void
ed_end(void)
{
  putrange(cons.pos, cons.len);
  cons.pos = cons.len;
}

static void
ed_wordleft(void)
{
  while (cons.pos > 0 && cons.line[cons.pos - 1] == ' ')
    ed_left();
  while (cons.pos > 0 && cons.line[cons.pos - 1] != ' ')
    ed_left();
}

static void
ed_wordright(void)
{
  while (cons.pos < cons.len && cons.line[cons.pos] == ' ')
    ed_right();
  while (cons.pos < cons.len && cons.line[cons.pos] != ' ')
    ed_right();
}

// Ctrl-K: delete from the cursor to the end of the line.
static void
ed_killend(void)
{
  int n = cons.len - cons.pos;
  putspaces(n);
  putback(n);
  cons.len = cons.pos;
}

// Ctrl-W: delete the word before the cursor.
static void
ed_killword(void)
{
  int j = cons.pos;
  while (j > 0 && cons.line[j - 1] == ' ')
    j--;
  while (j > 0 && cons.line[j - 1] != ' ')
    j--;
  int n = cons.pos - j;
  if (n == 0)
    return;
  putback(n);
  memmove(&cons.line[j], &cons.line[cons.pos], cons.len - cons.pos);
  cons.len -= n;
  cons.pos = j;
  putrange(cons.pos, cons.len);
  putspaces(n);
  putback(cons.len - cons.pos + n);
}

// Replace the whole line on screen and in memory with s[0..n).
static void
ed_setline(char *s, int n)
{
  int old = cons.len;
  putback(cons.pos);
  memmove(cons.line, s, n);
  cons.len = cons.pos = n;
  putrange(0, n);
  if (old > n) {
    putspaces(old - n);
    putback(old - n);
  }
}

// Show the sel-th newest history entry (0 = the line being typed).
static void
hist_show(int sel)
{
  if (sel == 0) {
    ed_setline(cons.draft, cons.draftlen);
  } else {
    int idx = (cons.hnext - sel + HISTSIZE) % HISTSIZE;
    ed_setline(cons.hist[idx], cons.hlen[idx]);
  }
  cons.hsel = sel;
}

static void
hist_up(void)
{
  if (cons.hsel >= cons.hcount)
    return;
  if (cons.hsel == 0) {
    memmove(cons.draft, cons.line, cons.len);
    cons.draftlen = cons.len;
  }
  hist_show(cons.hsel + 1);
}

static void
hist_down(void)
{
  if (cons.hsel > 0)
    hist_show(cons.hsel - 1);
}

// Remember the finished line (skip empty lines and repeats of the last one).
static void
hist_add(void)
{
  int last = (cons.hnext - 1 + HISTSIZE) % HISTSIZE;

  if (cons.len == 0)
    return;
  if (cons.hcount > 0 && cons.hlen[last] == cons.len &&
      memcmp(cons.hist[last], cons.line, cons.len) == 0)
    return;
  memmove(cons.hist[cons.hnext], cons.line, cons.len);
  cons.hlen[cons.hnext] = cons.len;
  cons.hnext = (cons.hnext + 1) % HISTSIZE;
  if (cons.hcount < HISTSIZE)
    cons.hcount++;
}

// Enter (eof = 0) or Ctrl-D (eof = 1): hand the typed line to readers.
static void
ed_flush(int eof)
{
  // The line, plus one terminator, must fit into the circular buffer.
  // If readers are far behind, ignore the key; it can be pressed again.
  if (cons.e - cons.r + cons.len + 1 > INPUT_BUF_SIZE)
    return;

  putrange(cons.pos, cons.len); // cursor to the end of the line
  consputc(eof ? C('D') : '\n');
  hist_add();
  for (int i = 0; i < cons.len; i++)
    cons.buf[cons.e++ % INPUT_BUF_SIZE] = cons.line[i];
  cons.buf[cons.e++ % INPUT_BUF_SIZE] = eof ? C('D') : '\n';
  cons.w = cons.e;
  cons.len = cons.pos = 0;
  cons.hsel = 0;
  wakeup(&cons.r);
}

//
// user write() system calls to the console go here.
// uses sleep() and UART interrupts.
//
int
consolewrite(int user_src, uint64 src, int n)
{
  char buf[32]; // move batches from user space to uart.
  int i = 0;

  while (i < n) {
    int nn = sizeof(buf);
    if (nn > n - i)
      nn = n - i;
    if (either_copyin(buf, user_src, src + i, nn) == -1)
      break;
    uartwrite(buf, nn);
    i += nn;
  }

  return i;
}

//
// user read()s from the console go here.
// copy (up to) a whole input line to dst.
// user_dst indicates whether dst is a user
// or kernel address.
//
int
consoleread(int user_dst, uint64 dst, int n)
{
  uint target;
  int c;
  char cbuf;

  target = n;
  acquire(&cons.lock);
  while (n > 0) {
    // wait until interrupt handler has put some
    // input into cons.buffer.
    while (cons.r == cons.w) {
      if (killed(myproc())) {
        release(&cons.lock);
        return -1;
      }
      sleep_prepare(&cons.r);
      release(&cons.lock);
      sleep();
      acquire(&cons.lock);
    }

    c = cons.buf[cons.r++ % INPUT_BUF_SIZE];

    if (c == C('D')) { // end-of-file
      if (n < target) {
        // Save ^D for next time, to make sure
        // caller gets a 0-byte result.
        cons.r--;
      }
      break;
    }

    // copy the input byte to the user-space buffer.
    cbuf = c;
    if (either_copyout(user_dst, dst, &cbuf, 1) == -1)
      break;

    dst++;
    --n;

    if (c == '\n') {
      // a whole line has arrived, return to
      // the user-level read().
      break;
    }
  }
  release(&cons.lock);

  return target - n;
}

//
// the console input interrupt handler.
// uartintr() calls this for each input character.
// do erase/kill processing, append to cons.buf,
// wake up consoleread() if a whole line has arrived.
//
static void
handlechar(int c)
{
  switch (c) {
  case C('P'): // Print process list.
    procdump();
    break;
  case C('U'): // Kill the whole line.
    ed_setline("", 0);
    break;
  case C('H'): // Backspace
  case '\x7f': // Delete key (sends DEL)
    ed_backspace();
    break;
  case C('A'): // Start of line
    ed_home();
    break;
  case C('E'): // End of line
    ed_end();
    break;
  case C('B'): // Left
    ed_left();
    break;
  case C('F'): // Right
    ed_right();
    break;
  case C('K'): // Kill to the end of line
    ed_killend();
    break;
  case C('W'): // Kill the word before the cursor
    ed_killword();
    break;
  case C('N'): // Next history line
    hist_down();
    break;
  case C('D'): // End of file
    ed_flush(1);
    break;
  case '\r':
  case '\n':
    ed_flush(0);
    break;
  case '\x1b': // start of an escape sequence (arrow keys etc.)
    cons.esc = 1;
    break;
  default:
    if (c != 0)
      ed_insert(c);
    break;
  }
}

// Feed one byte of an escape sequence ("ESC [ A" = up arrow, ...).
static void
escintr(int c)
{
  if (cons.esc == 1) {
    if (c == '[' || c == 'O') {
      cons.esc = (c == '[') ? 2 : 3;
      cons.par[0] = cons.par[1] = 0;
      cons.npar = 0;
    } else {
      cons.esc = 0; // not a sequence: treat c as an ordinary key
      handlechar(c);
    }
    return;
  }

  if (cons.esc == 2 && c >= '0' && c <= '9') {
    if (cons.par[cons.npar] < 1000)
      cons.par[cons.npar] = cons.par[cons.npar] * 10 + (c - '0');
    return;
  }
  if (cons.esc == 2 && c == ';') {
    if (cons.npar < 1)
      cons.npar++;
    return;
  }

  // c is the final byte. A modifier (Ctrl = 5, Alt = 3) moves by words.
  int word = cons.par[1] == 5 || cons.par[1] == 3;
  cons.esc = 0;
  switch (c) {
  case 'A':
    hist_up();
    break;
  case 'B':
    hist_down();
    break;
  case 'C':
    if (word)
      ed_wordright();
    else
      ed_right();
    break;
  case 'D':
    if (word)
      ed_wordleft();
    else
      ed_left();
    break;
  case 'H':
    ed_home();
    break;
  case 'F':
    ed_end();
    break;
  case '~':
    if (cons.par[0] == 1 || cons.par[0] == 7)
      ed_home();
    else if (cons.par[0] == 4 || cons.par[0] == 8)
      ed_end();
    else if (cons.par[0] == 3)
      ed_delete();
    break;
  }
}

void
consoleintr(int c)
{
  acquire(&cons.lock);
  if (cons.esc)
    escintr(c);
  else
    handlechar(c);
  release(&cons.lock);
}

void
consoleinit(void)
{
  initlock(&cons.lock, "cons");

  uartinit();

  // connect read and write system calls
  // to consoleread and consolewrite.
  devsw[CONSOLE].read = consoleread;
  devsw[CONSOLE].write = consolewrite;
}
