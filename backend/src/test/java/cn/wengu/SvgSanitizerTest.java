package cn.wengu;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class SvgSanitizerTest {

    @Test
    void keepsBasicSmilAnimationAndAddsRootAttributes() {
        String raw = """
            ```svg
            <svg viewBox="0 0 800 500">
              <rect x="0" y="0" width="800" height="500" fill="#ffffff"/>
              <text x="40" y="80" font-size="22">解方程 x² = 4</text>
              <g opacity="0">
                <animate attributeName="opacity" begin="2s" dur="1s" from="0" to="1" fill="freeze"/>
                <path d="M40 120 L400 120" stroke="#333" stroke-width="3"/>
              </g>
            </svg>
            ```
            """;
        String svg = SvgSanitizer.sanitize(raw);
        assertNotNull(svg);
        assertTrue(svg.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\""));
        assertTrue(svg.contains("viewBox=\"0 0 800 500\""));
        assertTrue(svg.contains("<text"));
        assertTrue(svg.contains("<animate"));
        assertTrue(svg.contains("begin=\"2s\""));
        assertTrue(svg.contains("fill=\"freeze\""));
        assertFalse(svg.contains("```"));
    }

    @Test
    void removesScriptsForeignContentHandlersAndUnsafeLinks() {
        String raw = """
            <svg viewBox="0 0 800 500">
              <script>alert('x')</script>
              <foreignObject><div xmlns="http://www.w3.org/1999/xhtml">bad</div></foreignObject>
              <style>@import url(https://evil.test/x.css);</style>
              <rect x="0" y="0" width="800" height="500" fill="#fff" onclick="alert(1)"/>
              <image href="https://evil.test/a.png" width="20" height="20"/>
              <a href="javascript:alert(2)"><text x="10" y="40">click</text></a>
              <path d="M10 80 L200 80" stroke="url(https://evil.test/p.svg)" onload="alert(3)"/>
              <animate attributeName="href" to="javascript:alert(4)" begin="0s" dur="1s"/>
              <text x="20" y="140" style="fill:red;background:url(https://evil.test/bg.png)">safe text</text>
              <use href="https://evil.test/sprite.svg#x"/>
              <use href="#local-shape"/>
            </svg>
            """;
        String svg = SvgSanitizer.sanitize(raw);
        assertNotNull(svg);
        String lower = svg.toLowerCase();
        assertFalse(lower.contains("<script"));
        assertFalse(lower.contains("alert("));
        assertFalse(lower.contains("foreignobject"));
        assertFalse(lower.contains("<style"));
        assertFalse(lower.contains("<image"));
        assertFalse(lower.contains("javascript:"));
        assertFalse(lower.contains("evil.test"));
        assertFalse(lower.contains("onclick"));
        assertFalse(lower.contains("onload"));
        assertTrue(svg.contains("safe text"));
        assertTrue(svg.contains("href=\"#local-shape\""));
        assertFalse(svg.contains("attributeName=\"href\""));
        assertFalse(svg.contains("click"));
    }

    @Test
    void allowsLocalPaintReferencesAndRejectsBlankGraphics() {
        String raw = """
            <svg viewBox="0 0 800 500">
              <defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs>
              <rect x="0" y="0" width="800" height="500" fill="#fff"/>
              <rect x="20" y="20" width="100" height="60" fill="url(#g)"/>
            </svg>
            """;
        String svg = SvgSanitizer.sanitize(raw);
        assertNotNull(svg);
        assertTrue(svg.contains("url(#g)"));
        assertTrue(svg.contains("<linearGradient"));
        assertNull(SvgSanitizer.sanitize("<svg><rect width=\"800\" height=\"500\" fill=\"#fff\"/></svg>"));
        assertNull(SvgSanitizer.sanitize("not svg"));
        assertNull(SvgSanitizer.sanitize("<svg><text>unclosed</text>"));
        assertNull(SvgSanitizer.sanitize(""));
        assertNull(SvgSanitizer.sanitize(null));
    }

    @Test
    void closesUnbalancedTagsAndEscapesText() {
        String svg = SvgSanitizer.sanitize(
            "<svg><rect x=\"0\" y=\"0\" width=\"800\" height=\"500\" fill=\"#fff\"/>" +
            "<g><text x=\"20\" y=\"60\">a < b & c</text></svg>"
        );
        assertNotNull(svg);
        assertTrue(svg.endsWith("</svg>"));
        assertTrue(svg.contains("a &lt; b &amp; c"));
        assertTrue(svg.contains("</g>"));
    }
}
