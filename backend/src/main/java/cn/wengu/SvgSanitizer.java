package cn.wengu;

import java.util.*;
import java.util.regex.*;

/**
 * Defangs model-generated SVG before it is stored or rendered in a sandboxed iframe.
 * Only basic SVG elements and attributes are kept; scripts, foreign content, event
 * handlers and non-local references are removed instead of escaped.
 */
final class SvgSanitizer {

    private static final int MAX_RAW = 200_000;
    private static final int MAX_OUTPUT = 200_000;

    private static final Map<String, String> ELEMENTS = new HashMap<>();

    static {
        for (String name : List.of(
            "svg", "g", "rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "text",
            "tspan", "defs", "marker", "use", "animate", "set", "animateTransform", "animateMotion",
            "title", "desc", "metadata", "clipPath", "mask", "linearGradient", "radialGradient",
            "stop", "pattern", "filter", "feGaussianBlur", "feOffset", "feMerge", "feMergeNode",
            "feColorMatrix", "feBlend", "feFlood", "feComposite"
        )) ELEMENTS.put(name.toLowerCase(Locale.ROOT), name);
    }

    private static final Pattern ATTR_NAME = Pattern.compile("[A-Za-z_:][A-Za-z0-9_.:-]*");
    private static final Pattern BARE_AMP = Pattern.compile(
        "&(?!(?:[A-Za-z][A-Za-z0-9]+|#\\d+|#x[0-9A-Fa-f]+);)"
    );
    private static final Pattern URL = Pattern.compile("(?i)url\\s*\\(([^)]*)\\)");
    private static final Pattern VISIBLE = Pattern.compile(
        "(?i)<(?:text|path|line|polyline|polygon|circle|ellipse|use)\\b"
    );
    private static final Pattern RECT = Pattern.compile("(?i)<rect\\b");

    private SvgSanitizer() {}

    /** Returns a cleaned SVG document, or null when the input cannot be used safely. */
    static String sanitize(String raw) {
        if (raw == null || raw.isBlank() || raw.length() > MAX_RAW) return null;
        String lower = raw.toLowerCase(Locale.ROOT);
        int start = lower.indexOf("<svg");
        int end = lower.lastIndexOf("</svg>");
        if (start < 0 || end < start) return null;
        String source = raw.substring(start, end + 6);
        String output = scan(source);
        if (output == null || output.length() > MAX_OUTPUT) return null;
        if (!output.regionMatches(true, 0, "<svg", 0, 4)) return null;
        String cleaned = output.toLowerCase(Locale.ROOT);
        for (String forbidden : List.of(
            "<script", "<iframe", "<object", "<embed", "<foreignobject", "<style", "<image", "<a ",
            "javascript:", "vbscript:", " onload", " onclick", " onerror"
        )) if (cleaned.contains(forbidden)) return null;
        if (!VISIBLE.matcher(output).find()) {
            int rects = 0;
            Matcher matcher = RECT.matcher(output);
            while (matcher.find()) rects++;
            // A white background rect alone is not an explainer.
            if (rects < 2) return null;
        }
        return output;
    }

    private static String scan(String raw) {
        StringBuilder out = new StringBuilder(Math.min(MAX_OUTPUT, raw.length()));
        Deque<Frame> frames = new ArrayDeque<>();
        int i = 0, n = raw.length();
        while (i < n) {
            char c = raw.charAt(i);
            if (c == '<') {
                if (raw.startsWith("<!--", i)) {
                    int close = raw.indexOf("-->", i + 4);
                    i = close < 0 ? n : close + 3;
                    continue;
                }
                if (raw.startsWith("<![CDATA[", i)) {
                    int close = raw.indexOf("]]>", i + 9);
                    i = close < 0 ? n : close + 3;
                    continue;
                }
                if (raw.startsWith("<?", i)) {
                    int close = raw.indexOf("?>", i + 2);
                    i = close < 0 ? n : close + 2;
                    continue;
                }
                if (raw.startsWith("<!", i)) {
                    int close = raw.indexOf('>', i + 2);
                    i = close < 0 ? n : close + 1;
                    continue;
                }
                if (raw.startsWith("</", i)) {
                    int close = raw.indexOf('>', i + 2);
                    if (close < 0) break;
                    String name = raw.substring(i + 2, close).trim();
                    int space = name.indexOf(' ');
                    if (space >= 0) name = name.substring(0, space);
                    closeTag(frames, out, name);
                    i = close + 1;
                    continue;
                }
                if (i + 1 < n && Character.isLetter(raw.charAt(i + 1))) {
                    int j = i + 1;
                    char quote = 0;
                    while (j < n) {
                        char ch = raw.charAt(j);
                        if (quote != 0) {
                            if (ch == quote) quote = 0;
                        } else if (ch == '"' || ch == '\'') quote = ch;
                        else if (ch == '>') break;
                        j++;
                    }
                    if (j < n) {
                        String tag = raw.substring(i + 1, j).strip();
                        boolean selfClosing = tag.endsWith("/");
                        if (selfClosing) tag = tag.substring(0, tag.length() - 1).stripTrailing();
                        int k = 0;
                        while (k < tag.length() && !Character.isWhitespace(tag.charAt(k))) k++;
                        if (k > 0 && ATTR_NAME.matcher(tag.substring(0, k)).matches()) {
                            openTag(
                                frames,
                                out,
                                tag.substring(0, k),
                                k < tag.length() ? tag.substring(k) : "",
                                selfClosing
                            );
                            i = j + 1;
                            continue;
                        }
                    }
                }
            }
            int next = raw.indexOf('<', i + 1);
            if (next < 0) next = n;
            String text = raw.substring(i, next);
            if (!frames.isEmpty() && frames.peek().allowed && !text.isEmpty()) {
                out.append(escapeText(text));
            }
            i = next;
        }
        while (!frames.isEmpty()) {
            Frame frame = frames.pop();
            if (frame.allowed) out.append("</").append(frame.name).append('>');
        }
        return out.toString();
    }

    private static void openTag(
        Deque<Frame> frames, StringBuilder out, String name, String attrSource, boolean selfClosing
    ) {
        String rawLower = name.toLowerCase(Locale.ROOT);
        String canonical = ELEMENTS.get(rawLower);
        boolean root = frames.isEmpty();
        boolean parentAllowed = root || frames.peek().allowed;
        boolean allowed = canonical != null && parentAllowed && (!root || rawLower.equals("svg"));
        if (!allowed) {
            if (!selfClosing) frames.push(new Frame(canonical == null ? rawLower : canonical, false));
            return;
        }
        List<Attr> attrs = parseAttributes(attrSource);
        if (root) attrs = rootAttributes(attrs);
        out.append('<').append(canonical);
        for (Attr attr : attrs) {
            out.append(' ').append(attr.name()).append("=\"").append(escapeAttr(attr.value())).append('"');
        }
        if (selfClosing) {
            out.append("/>");
        } else {
            out.append('>');
            frames.push(new Frame(canonical, true));
        }
    }

    private static void closeTag(Deque<Frame> frames, StringBuilder out, String name) {
        if (name.isEmpty()) return;
        String target = ELEMENTS.getOrDefault(name.toLowerCase(Locale.ROOT), name.toLowerCase(Locale.ROOT));
        boolean exists = frames.stream().anyMatch(frame -> frame.name.equals(target));
        if (!exists) return;
        while (!frames.isEmpty()) {
            Frame frame = frames.pop();
            if (frame.allowed) out.append("</").append(frame.name).append('>');
            if (frame.name.equals(target)) break;
        }
    }

    private static List<Attr> rootAttributes(List<Attr> attrs) {
        List<Attr> result = new ArrayList<>();
        result.add(new Attr("xmlns", "http://www.w3.org/2000/svg"));
        boolean viewBox = false;
        for (Attr attr : attrs) {
            String lower = attr.name().toLowerCase(Locale.ROOT);
            if (lower.equals("xmlns")) continue;
            if (lower.equals("viewbox")) viewBox = true;
            result.add(attr);
        }
        if (!viewBox) result.add(new Attr("viewBox", "0 0 800 500"));
        return result;
    }

    private static List<Attr> parseAttributes(String source) {
        List<Attr> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int i = 0, n = source.length();
        while (i < n) {
            while (i < n && (Character.isWhitespace(source.charAt(i)) || source.charAt(i) == '/')) i++;
            if (i >= n) break;
            int start = i;
            while (
                i < n &&
                !Character.isWhitespace(source.charAt(i)) &&
                source.charAt(i) != '=' &&
                source.charAt(i) != '/'
            ) i++;
            String name = source.substring(start, i);
            while (i < n && Character.isWhitespace(source.charAt(i))) i++;
            String value = "";
            if (i < n && source.charAt(i) == '=') {
                i++;
                while (i < n && Character.isWhitespace(source.charAt(i))) i++;
                if (i < n && (source.charAt(i) == '"' || source.charAt(i) == '\'')) {
                    char quote = source.charAt(i++);
                    int begin = i;
                    while (i < n && source.charAt(i) != quote) i++;
                    value = source.substring(begin, Math.min(i, n));
                    if (i < n) i++;
                } else {
                    int begin = i;
                    while (i < n && !Character.isWhitespace(source.charAt(i))) i++;
                    value = source.substring(begin, i);
                }
            }
            if (name.isEmpty() || !ATTR_NAME.matcher(name).matches()) continue;
            if (!seen.add(name.toLowerCase(Locale.ROOT))) continue;
            Attr attr = cleanAttribute(name, value);
            if (attr != null) result.add(attr);
        }
        return result;
    }

    private static Attr cleanAttribute(String name, String value) {
        String lower = name.toLowerCase(Locale.ROOT);
        if (lower.startsWith("on")) return null;
        if (
            lower.equals("src") ||
            lower.equals("srcset") ||
            lower.equals("action") ||
            lower.equals("formaction")
        ) return null;
        if (lower.equals("href") || lower.equals("xlink:href")) {
            String ref = value.trim();
            return ref.startsWith("#") ? new Attr(name, ref) : null;
        }
        if (lower.equals("attributename")) {
            String target = value.trim().toLowerCase(Locale.ROOT);
            if (
                target.startsWith("on") ||
                target.equals("href") ||
                target.equals("xlink:href") ||
                target.equals("src") ||
                target.equals("style")
            ) return null;
        }
        if (
            lower.contains(":") &&
            !lower.equals("xlink:href") &&
            !lower.equals("xml:space") &&
            !lower.equals("xml:lang") &&
            !lower.equals("xmlns:xlink")
        ) return null;
        if (lower.equals("style")) {
            String css = cleanStyle(value);
            return css.isBlank() ? null : new Attr(name, css);
        }
        String probe = value.toLowerCase(Locale.ROOT);
        if (
            probe.contains("javascript:") ||
            probe.contains("vbscript:") ||
            probe.contains("data:text/html") ||
            probe.contains("@import") ||
            hasUnsafeUrl(value)
        ) return null;
        return new Attr(name, value);
    }

    private static boolean hasUnsafeUrl(String value) {
        Matcher matcher = URL.matcher(value);
        while (matcher.find()) {
            String inner = matcher.group(1).replace("\"", "").replace("'", "").trim();
            if (!inner.startsWith("#")) return true;
        }
        return false;
    }

    private static String cleanStyle(String css) {
        String style = css
            .replaceAll("(?is)@import[^;]*;?", "")
            .replaceAll("(?is)expression\\s*\\([^)]*\\)", "")
            .replaceAll("(?is)javascript\\s*:", "")
            .replaceAll("(?is)vbscript\\s*:", "")
            .replaceAll("(?is)behavior\\s*:[^;]*;?", "")
            .replaceAll("(?is)-moz-binding\\s*:[^;]*;?", "");
        Matcher matcher = URL.matcher(style);
        StringBuilder safe = new StringBuilder();
        while (matcher.find()) {
            String inner = matcher.group(1).replace("\"", "").replace("'", "").trim();
            if (inner.startsWith("#")) {
                matcher.appendReplacement(safe, Matcher.quoteReplacement("url(" + inner + ")"));
            } else {
                matcher.appendReplacement(safe, "");
            }
        }
        matcher.appendTail(safe);
        style = safe.toString();
        String lower = style.toLowerCase(Locale.ROOT);
        if (
            lower.contains("javascript:") ||
            lower.contains("vbscript:") ||
            lower.contains("@import") ||
            hasUnsafeUrl(style)
        ) return "";
        return style.trim();
    }

    private static String escapeAttr(String value) {
        return BARE_AMP.matcher(value)
            .replaceAll("&amp;")
            .replace("\"", "&quot;")
            .replace("<", "&lt;")
            .replace(">", "&gt;");
    }

    private static String escapeText(String value) {
        return BARE_AMP.matcher(value).replaceAll("&amp;").replace("<", "&lt;");
    }

    private record Attr(String name, String value) {}

    private record Frame(String name, boolean allowed) {}
}
