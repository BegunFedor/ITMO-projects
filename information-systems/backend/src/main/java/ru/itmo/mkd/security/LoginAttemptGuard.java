package ru.itmo.mkd.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import ru.itmo.mkd.exception.TooManyAttemptsException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class LoginAttemptGuard {

    private record Attempts(int failures, Instant lockedUntil) {
    }

    private final Map<String, Attempts> attempts = new ConcurrentHashMap<>();
    private final int maxFailures;
    private final Duration lockDuration;
    private final Clock clock;

    public LoginAttemptGuard(@Value("${mkd.login.max-failures:5}") int maxFailures,
                             @Value("${mkd.login.lock-duration:PT5M}") Duration lockDuration) {
        this.maxFailures = maxFailures;
        this.lockDuration = lockDuration;
        this.clock = Clock.systemUTC();
    }

    public void checkAllowed(String login) {
        Attempts current = attempts.get(key(login));
        if (current != null && current.lockedUntil() != null && current.lockedUntil().isAfter(clock.instant())) {
            throw new TooManyAttemptsException("Login " + login + " is temporarily locked");
        }
    }

    public void registerFailure(String login) {
        attempts.compute(key(login), (k, current) -> {
            int failures = (current == null || isExpired(current) ? 0 : current.failures()) + 1;
            Instant lockedUntil = failures >= maxFailures ? clock.instant().plus(lockDuration) : null;
            return new Attempts(lockedUntil != null ? 0 : failures, lockedUntil);
        });
    }

    public void registerSuccess(String login) {
        attempts.remove(key(login));
    }

    private boolean isExpired(Attempts current) {
        return current.lockedUntil() != null && !current.lockedUntil().isAfter(clock.instant());
    }

    private static String key(String login) {
        return login.trim().toLowerCase(Locale.ROOT);
    }
}
