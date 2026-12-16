package cn.wengu;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class Accounts {

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;
    private final Throttle throttle;
    private final boolean configured;

    Accounts(JdbcTemplate db, BCryptPasswordEncoder encoder, Throttle throttle, DoubaoClient ark) {
        this.db = db;
        this.encoder = encoder;
        this.throttle = throttle;
        this.configured = ark.enabled();
    }

    record Login(@NotBlank @Email @Size(max = 254) String email, @NotBlank @Size(max = 128) String password) {}

    record Registration(
        @NotBlank @Email @Size(max = 254) String email,
        @NotBlank @Size(max = 100) String name,
        @NotBlank @Size(min = 8, max = 128) String password
    ) {}

    record Profile(
        @NotBlank @Email @Size(max = 254) String email,
        @NotBlank @Size(max = 100) String name,
        @NotNull @Pattern(regexp = "|primary|junior_high|senior_high|university") String stage,
        @NotNull @Pattern(regexp = "light|dark|system") String theme,
        @NotNull @Pattern(regexp = "zh|en") String lang,
        boolean aiConsent
    ) {}

    record Password(
        @NotBlank @Size(max = 128) String currentPassword,
        @NotBlank @Size(min = 8, max = 128) String password
    ) {}

    static String email(String s) {
        return s.strip().toLowerCase(Locale.ROOT);
    }

    static String encode(BCryptPasswordEncoder encoder, String value) {
        if (value.getBytes(StandardCharsets.UTF_8).length > 72) throw new ApiError(400, "tooLong");
        return encoder.encode(value);
    }

    @PostMapping("/auth/register")
    void register(@Valid @RequestBody Registration body, HttpServletRequest request) {
        throttle.hit("register" + request.getRemoteAddr(), 15);
        db.update(
            "INSERT INTO students(id,email,name,password_hash,created_at) VALUES(?,?,?,?,?)",
            UUID.randomUUID().toString(),
            email(body.email),
            body.name.strip(),
            encode(encoder, body.password),
            System.currentTimeMillis()
        );
    }

    @PostMapping("/auth/login")
    Map<String, Object> login(@Valid @RequestBody Login body, HttpServletRequest req) {
        String key = "login" + req.getRemoteAddr() + email(body.email);
        throttle.hit(key, 12);
        var rows = db.queryForList(
            "SELECT id,password_hash,auth_version FROM students WHERE email=? AND enabled=1",
            email(body.email)
        );
        if (
            rows.isEmpty() ||
            body.password.getBytes(StandardCharsets.UTF_8).length > 72 ||
            !encoder.matches(body.password, (String) rows.get(0).get("password_hash"))
        ) throw new ApiError(401, "loginFailed");
        throttle.clear(key);
        if (req.getSession(false) != null) req.getSession(false).invalidate();
        var session = req.getSession(true);
        String id = (String) rows.get(0).get("id");
        session.setAttribute("id", id);
        session.setAttribute("version", rows.get(0).get("auth_version"));
        return profile(id);
    }

    @PostMapping("/auth/logout")
    void logout(HttpServletRequest req) {
        if (req.getSession(false) != null) req.getSession(false).invalidate();
    }

    @GetMapping("/me")
    Map<String, Object> profile(@RequestAttribute String student) {
        var row = db.queryForMap(
            "SELECT id,email,name,stage,theme,lang,ai_consent AS aiConsent FROM students WHERE id=?",
            student
        );
        row.put("configured", configured);
        return row;
    }

    @PutMapping("/me")
    @Transactional
    Map<String, Object> update(@RequestAttribute String student, @Valid @RequestBody Profile body) {
        String current = db.queryForObject(
            "SELECT email FROM students WHERE id=? FOR UPDATE",
            String.class,
            student
        );
        if (!email(body.email).equals(current)) db.update(
            "DELETE FROM password_resets WHERE student_id=?",
            student
        );
        db.update(
            "UPDATE students SET email=?,name=?,stage=?,theme=?,lang=?,ai_consent=? WHERE id=?",
            email(body.email),
            body.name.strip(),
            body.stage,
            body.theme,
            body.lang,
            body.aiConsent,
            student
        );
        return profile(student);
    }

    @PutMapping("/me/password")
    @Transactional
    void changePassword(
        @RequestAttribute String student,
        @Valid @RequestBody Password body,
        HttpServletRequest req
    ) {
        String current = db.queryForObject(
            "SELECT password_hash FROM students WHERE id=? FOR UPDATE",
            String.class,
            student
        );
        if (!encoder.matches(body.currentPassword, current)) throw new ApiError(400, "wrongPw");
        db.update(
            "UPDATE students SET password_hash=?,auth_version=auth_version+1 WHERE id=?",
            encode(encoder, body.password),
            student
        );
        db.update("DELETE FROM password_resets WHERE student_id=?", student);
        logout(req);
    }
}
