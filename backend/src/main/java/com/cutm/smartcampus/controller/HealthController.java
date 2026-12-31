
package com.cutm.smartcampus.controller;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {

    @GetMapping("/api/health")
    public Map<String, Object> health() {
        return Map.of(
            "success", true,
            "message", "CUTM Smart Campus Backend is running",
            "application", "CUTM Smart Campus",
            "status", "UP"
        );
    }
}
