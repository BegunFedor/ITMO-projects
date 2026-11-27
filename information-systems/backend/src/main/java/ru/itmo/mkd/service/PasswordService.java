package ru.itmo.mkd.service;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.itmo.mkd.dto.auth.ChangePasswordRequest;
import ru.itmo.mkd.entity.AppUser;
import ru.itmo.mkd.exception.BusinessRuleException;
import ru.itmo.mkd.exception.ErrorCodes;
import ru.itmo.mkd.exception.NotFoundException;
import ru.itmo.mkd.procedure.AccountProcedures;
import ru.itmo.mkd.repository.AppUserRepository;
import ru.itmo.mkd.security.CurrentUser;
import ru.itmo.mkd.security.PasswordHasher;

@Service
public class PasswordService {

    private final AppUserRepository userRepository;
    private final AccountProcedures accountProcedures;
    private final PasswordHasher passwordHasher;

    public PasswordService(AppUserRepository userRepository, AccountProcedures accountProcedures,
                           PasswordHasher passwordHasher) {
        this.userRepository = userRepository;
        this.accountProcedures = accountProcedures;
        this.passwordHasher = passwordHasher;
    }

    @Transactional
    public void change(CurrentUser current, ChangePasswordRequest request) {
        AppUser user = userRepository.findById(current.id())
                .orElseThrow(() -> NotFoundException.of("User " + current.id()));
        if (!passwordHasher.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new BusinessRuleException(ErrorCodes.WRONG_PASSWORD, "Current password does not match");
        }
        accountProcedures.changePassword(user.getId(), passwordHasher.hash(request.newPassword()));
    }
}
