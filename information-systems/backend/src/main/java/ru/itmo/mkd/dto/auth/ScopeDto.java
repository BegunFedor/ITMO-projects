package ru.itmo.mkd.dto.auth;

import ru.itmo.mkd.dto.reference.HouseDto;
import ru.itmo.mkd.dto.reference.MyApartmentDto;

import java.util.List;

public record ScopeDto(String organization, String district, String position,
                       List<HouseDto> houses, List<MyApartmentDto> apartments) {
}
