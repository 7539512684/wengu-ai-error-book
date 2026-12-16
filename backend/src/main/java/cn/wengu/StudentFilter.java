package cn.wengu;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
class StudentFilter extends OncePerRequestFilter {

    private final JdbcTemplate db;
    private static final Set<String> PUBLIC = Set.of(
        "/api/health",
        "/api/auth/login",
        "/api/auth/register",
        "/api/auth/recovery",
        "/api/auth/reset",
        "/api/auth/logout"
    );

    StudentFilter(JdbcTemplate db) {
        this.db = db;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
        throws ServletException, IOException
    {
        String path = req.getServletPath();
        if (path.isEmpty()) path = req.getRequestURI().substring(req.getContextPath().length());
        if (
            req.getMethod().equals("GET") &&
            Set.of("/login", "/register", "/notebooks", "/stats", "/profile").contains(path)
        ) {
            res.sendRedirect("/#" + path);
            return;
        }
        if (path.startsWith("/api/")) {
            res.setHeader("Cache-Control", "no-store");
            if (!req.getMethod().equals("GET") && !"1".equals(req.getHeader("X-Wengu"))) {
                reject(res, 403, "invalid");
                return;
            }
            if (req.getContentLengthLong() > 12_000_000) {
                reject(res, 413, "tooLong");
                return;
            }
            if (!PUBLIC.contains(path)) {
                var session = req.getSession(false);
                String id = session == null ? null : (String) session.getAttribute("id");
                if (
                    id == null ||
                    db
                        .queryForList(
                            "SELECT id FROM students WHERE id=? AND auth_version=? AND enabled=1",
                            id,
                            session.getAttribute("version")
                        )
                        .isEmpty()
                ) {
                    reject(res, 401, "loginFailed");
                    return;
                }
                req.setAttribute("student", id);
            }
        }
        chain.doFilter(req, res);
    }

    private void reject(HttpServletResponse res, int status, String code) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json");
        res.getWriter().write("{\"code\":\"" + code + "\"}");
    }
}
