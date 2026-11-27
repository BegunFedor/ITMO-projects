package ru.itmo.mkd.service;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.itmo.mkd.dto.auth.ScopeDto;
import ru.itmo.mkd.entity.CompanyStaff;
import ru.itmo.mkd.entity.Inspector;
import ru.itmo.mkd.exception.ForbiddenException;
import ru.itmo.mkd.mapper.ReferenceMapper;
import ru.itmo.mkd.repository.CompanyStaffRepository;
import ru.itmo.mkd.repository.HouseRepository;
import ru.itmo.mkd.repository.InspectorRepository;
import ru.itmo.mkd.repository.ResidentApartmentRepository;
import ru.itmo.mkd.security.CurrentUser;

import java.util.List;

@Service
@Transactional(readOnly = true)
public class ProfileService {

    private final CompanyStaffRepository staffRepository;
    private final InspectorRepository inspectorRepository;
    private final HouseRepository houseRepository;
    private final ResidentApartmentRepository residentApartmentRepository;
    private final ReferenceMapper mapper;

    public ProfileService(CompanyStaffRepository staffRepository, InspectorRepository inspectorRepository,
                          HouseRepository houseRepository, ResidentApartmentRepository residentApartmentRepository,
                          ReferenceMapper mapper) {
        this.staffRepository = staffRepository;
        this.inspectorRepository = inspectorRepository;
        this.houseRepository = houseRepository;
        this.residentApartmentRepository = residentApartmentRepository;
        this.mapper = mapper;
    }

    public ScopeDto scope(CurrentUser user) {
        return switch (user.role()) {
            case RESIDENT -> new ScopeDto(null, null, null, List.of(),
                    mapper.toMyApartments(residentApartmentRepository.findByResident(user.id())));
            case EMPLOYEE, COMPANY_ADMIN -> {
                CompanyStaff staff = staffRepository.findWithCompany(user.id())
                        .orElseThrow(() -> ForbiddenException.of("User is not a company employee"));
                yield new ScopeDto(staff.getCompany().getName(), null, staff.getPosition(),
                        mapper.toHouseDtos(houseRepository.findByCompanyIdOrderByAddress(staff.getCompany().getId())),
                        List.of());
            }
            case INSPECTOR -> {
                Inspector inspector = inspectorRepository.findWithDistrict(user.id())
                        .orElseThrow(() -> ForbiddenException.of("User is not an inspector"));
                yield new ScopeDto(null, inspector.getDistrict().getName(), null,
                        mapper.toHouseDtos(houseRepository.findByDistrictIdOrderByAddress(
                                inspector.getDistrict().getId())),
                        List.of());
            }
        };
    }
}
