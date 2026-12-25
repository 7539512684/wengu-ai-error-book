package cn.wengu;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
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

    Accounts(JdbcTemplate db, BCryptPasswordEncoder encoder, Throttle throttle, DeepSeekClient ai) {
        this.db = db;
        this.encoder = encoder;
        this.throttle = throttle;
        this.configured = ai.enabled();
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
        boolean aiConsent,
        @Size(max = 40) String enrollment,
        @Size(max = 400_000) String avatar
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

    static String avatarData(String value) {
        if (value == null || value.isBlank()) return "";
        if (!value.startsWith("data:image/jpeg;base64,")) throw new ApiError(400, "imgError");
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(value.substring(23));
        } catch (IllegalArgumentException ex) {
            throw new ApiError(400, "imgError");
        }
        try (var in = new MemoryCacheImageInputStream(new java.io.ByteArrayInputStream(bytes))) {
            var reader = ImageIO.getImageReadersByFormatName("jpeg").next();
            try {
                reader.setInput(in);
                if (reader.getWidth(0) != 256 || reader.getHeight(0) != 256) throw new ApiError(400, "imgError");
            } finally {
                reader.dispose();
            }
        } catch (IOException ex) {
            throw new ApiError(400, "imgError");
        }
        return value;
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
            """
            SELECT s.id,s.email,s.name,s.stage,s.theme,s.lang,s.ai_consent AS aiConsent,
                   COALESCE(p.avatar,'') AS avatar,COALESCE(p.enrollment,'') AS enrollment
            FROM students s LEFT JOIN student_profiles p ON p.student_id=s.id
            WHERE s.id=?
            """,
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
        String avatar = avatarData(body.avatar);
        String enrollment = body.enrollment == null ? "" : body.enrollment.strip();
        db.update(
            """
            INSERT INTO student_profiles(student_id,avatar,enrollment) VALUES(?,?,?)
            ON DUPLICATE KEY UPDATE avatar=VALUES(avatar),enrollment=VALUES(enrollment)
            """,
            student,
            avatar,
            enrollment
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
