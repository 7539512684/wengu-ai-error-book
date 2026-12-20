package cn.wengu;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.*;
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
    private static final Set<String> SHELL = Set.of("", "/", "/index.html");
    private static final Set<String> CONDITIONAL = Set.of("if-modified-since", "if-none-match");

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
        if (
            (req.getMethod().equals("GET") || req.getMethod().equals("HEAD")) &&
            SHELL.contains(path)
        ) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            res.setHeader("Pragma", "no-cache");
            res.setDateHeader("Expires", 0);
            // Packaged index.html keeps a 1980 Last-Modified value, so a conditional request
            // would keep returning 304 after every rebuild. Always serve the current shell.
            chain.doFilter(new HttpServletRequestWrapper(req) {
                private boolean conditional(String name) {
                    return CONDITIONAL.contains(name.toLowerCase(Locale.ROOT));
                }

                @Override
                public String getHeader(String name) {
                    return conditional(name) ? null : super.getHeader(name);
                }

                @Override
                public Enumeration<String> getHeaders(String name) {
                    return conditional(name)
                        ? Collections.emptyEnumeration()
                        : super.getHeaders(name);
                }

                @Override
                public long getDateHeader(String name) {
                    return conditional(name) ? -1 : super.getDateHeader(name);
                }
            }, res);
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
