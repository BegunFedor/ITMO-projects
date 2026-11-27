package ru.itmo.mkd.exception;

import org.springframework.http.HttpStatus;

public class TooManyAttemptsException extends ApiException {

    public TooManyAttemptsException(String message) {
        super(ErrorCodes.TOO_MANY_ATTEMPTS, message);
    }

    @Override
    public HttpStatus getStatus() {
        return HttpStatus.TOO_MANY_REQUESTS;
    }
}
