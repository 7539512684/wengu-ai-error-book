package cn.wengu;

import java.util.Map;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;

@SpringBootApplication
@RestController
public class WenguApplication {

    public static void main(String[] args) {
        SpringApplication.run(WenguApplication.class, args);
    }

    @Bean
    BCryptPasswordEncoder passwords() {
        return new BCryptPasswordEncoder(11);
    }

    private final JdbcTemplate db;

    WenguApplication(JdbcTemplate db) {
        this.db = db;
    }

    @GetMapping("/api/health")
    Map<String, Object> health() {
        return Map.of(
            "status",
            "ok",
            "service",
            "wengu-spring",
            "database",
            db.queryForObject("SELECT 1", Integer.class) == 1 ? "mysql" : "unavailable"
        );
    }
}
