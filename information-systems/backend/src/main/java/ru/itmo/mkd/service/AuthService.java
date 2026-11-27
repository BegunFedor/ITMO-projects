package ru.itmo.mkd.service;

import org.springframework.stereotype.Service;

import java.util.Optional;

import org.springframework.transaction.annotation.Transactional;
import ru.itmo.mkd.dto.auth.LoginRequest;
import ru.itmo.mkd.dto.auth.UserDto;
import ru.itmo.mkd.entity.AppUser;
import ru.itmo.mkd.exception.AuthenticationException;
import ru.itmo.mkd.exception.ErrorCodes;
import ru.itmo.mkd.exception.NotFoundException;
import ru.itmo.mkd.mapper.UserMapper;
import ru.itmo.mkd.repository.AppUserRepository;
import ru.itmo.mkd.security.CurrentUser;
import ru.itmo.mkd.security.LoginAttemptGuard;
import ru.itmo.mkd.security.PasswordHasher;

@Service
public class AuthService {

    private final AppUserRepository userRepository;
    private final PasswordHasher passwordHasher;
    private final LoginAttemptGuard attemptGuard;
    private final UserMapper userMapper;
    private final String dummyHash;

    public AuthService(AppUserRepository userRepository, PasswordHasher passwordHasher,
                       LoginAttemptGuard attemptGuard, UserMapper userMapper) {
        this.userRepository = userRepository;
        this.passwordHasher = passwordHasher;
        this.attemptGuard = attemptGuard;
        this.userMapper = userMapper;
        this.dummyHash = passwordHasher.hash("dummy-password");
    }

    @Transactional(readOnly = true)
    public UserDto authenticate(LoginRequest login) {
        String name = login.login().trim();
        attemptGuard.checkAllowed(name);
        Optional<AppUser> user = userRepository.findByLoginIgnoreCase(name);
        boolean passwordOk = passwordHasher.matches(login.password(),
                user.map(AppUser::getPasswordHash).orElse(dummyHash));
        if (user.isEmpty() || !passwordOk || !user.get().isActive()) {
            attemptGuard.registerFailure(name);
            throw new AuthenticationException(ErrorCodes.BAD_CREDENTIALS, "Bad credentials");
        }
        attemptGuard.registerSuccess(name);
        return userMapper.toDto(user.get());
    }

    @Transactional(readOnly = true)
    public UserDto profile(CurrentUser current) {
        return userRepository.findById(current.id())
                .map(userMapper::toDto)
                .orElseThrow(() -> NotFoundException.of("User " + current.id()));
    }
}
