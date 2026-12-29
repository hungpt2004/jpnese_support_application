package com.example.it_jp_interview_server.translation.service;

import com.atilika.kuromoji.ipadic.Token;
import com.atilika.kuromoji.ipadic.Tokenizer;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Automatic local Japanese Furigana annotator powered by Kuromoji IPADIC.
 * Lazy-initializes the Tokenizer once on first use so server boot stays fast,
 * and aligns readings directly onto Kanji segments while keeping okurigana outside brackets
 * (e.g., 新しい -> 新[あたら]しい, 切り分ける -> 切[き]り分[わ]ける).
 */
@Service
public class FuriganaService {
    private static final Logger log = LoggerFactory.getLogger(FuriganaService.class);
    private static final Pattern EXISTING_RUBY_PATTERN = Pattern.compile(
            "([\\u4e00-\\u9faf\\u3400-\\u4dbf々ヶヵ]+)[\\[［][\\u3040-\\u30ffー]+[\\]］]"
    );

    private volatile Tokenizer tokenizer;

    private Tokenizer getTokenizer() {
        Tokenizer local = tokenizer;
        if (local == null) {
            synchronized (this) {
                local = tokenizer;
                if (local == null) {
                    long started = System.currentTimeMillis();
                    local = new Tokenizer();
                    tokenizer = local;
                    log.info("Initialized Kuromoji IPADIC tokenizer in {}ms", System.currentTimeMillis() - started);
                }
            }
        }
        return local;
    }

    /**
     * Converts plain Japanese text into bracketed ruby text {@code 漢字[ふりがな]},
     * preserving line breaks and leaving pure Kana/Latin/punctuation untouched.
     */
    public String annotateRuby(String japaneseText) {
        if (japaneseText == null || japaneseText.isBlank()) {
            return "";
        }
        String clean = stripRubyBrackets(japaneseText);
        if (!containsKanji(clean)) {
            return clean;
        }
        Tokenizer tok = getTokenizer();
        String[] lines = clean.split("\n", -1);
        StringBuilder out = new StringBuilder(clean.length() * 2);
        for (int i = 0; i < lines.length; i++) {
            if (i > 0) out.append('\n');
            String line = lines[i];
            if (line.isBlank()) {
                out.append(line);
                continue;
            }
            for (Token token : tok.tokenize(line)) {
                String surface = token.getSurface();
                if (!containsKanji(surface)) {
                    out.append(surface);
                    continue;
                }
                String reading = token.getReading();
                if (reading == null || reading.isBlank() || "*".equals(reading)) {
                    out.append(surface);
                    continue;
                }
                String hiraReading = katakanaToHiragana(reading);
                if (hiraReading.equals(katakanaToHiragana(surface))) {
                    out.append(surface);
                    continue;
                }
                out.append(alignSurfaceAndReading(surface, hiraReading));
            }
        }
        return out.toString();
    }

    public static String stripRubyBrackets(String text) {
        if (text == null || text.isBlank()) return "";
        return EXISTING_RUBY_PATTERN.matcher(text).replaceAll("$1");
    }

    public static boolean containsKanji(String text) {
        if (text == null || text.isEmpty()) return false;
        for (int i = 0; i < text.length(); i++) {
            if (isKanjiLike(text.charAt(i))) return true;
        }
        return false;
    }

    static String alignSurfaceAndReading(String surface, String hiraReading) {
        if (surface == null || surface.isEmpty() || hiraReading == null || hiraReading.isEmpty()) {
            return surface == null ? "" : surface;
        }
        // Split surface into alternating Kanji vs Non-Kanji runs
        List<Segment> segments = splitSegments(surface);
        if (segments.size() == 1 && segments.get(0).kanji) {
            return surface + "[" + hiraReading + "]";
        }

        // Build anchored regex from Non-Kanji kana chunks so each Kanji run captures its exact reading
        StringBuilder regex = new StringBuilder("^");
        int kanjiGroups = 0;
        for (Segment seg : segments) {
            if (seg.kanji) {
                regex.append("(.+?)");
                kanjiGroups++;
            } else {
                regex.append(Pattern.quote(katakanaToHiragana(seg.text)));
            }
        }
        regex.append("$");

        if (kanjiGroups > 0) {
            try {
                Matcher matcher = Pattern.compile(regex.toString()).matcher(hiraReading);
                if (matcher.matches()) {
                    StringBuilder result = new StringBuilder();
                    int groupIdx = 1;
                    for (Segment seg : segments) {
                        if (seg.kanji) {
                            String partReading = matcher.group(groupIdx++);
                            result.append(seg.text).append('[').append(partReading).append(']');
                        } else {
                            result.append(seg.text);
                        }
                    }
                    return result.toString();
                }
            } catch (Exception ignored) {
                // Fall back to outer prefix/suffix stripping below
            }
        }

        // Fallback: strip shared leading/trailing kana cleanly
        String surfHira = katakanaToHiragana(surface);
        int prefix = 0;
        while (prefix < surface.length() && prefix < hiraReading.length()
                && !isKanjiLike(surface.charAt(prefix))
                && surfHira.charAt(prefix) == hiraReading.charAt(prefix)) {
            prefix++;
        }
        int sEnd = surface.length();
        int rEnd = hiraReading.length();
        while (sEnd > prefix && rEnd > prefix
                && !isKanjiLike(surface.charAt(sEnd - 1))
                && surfHira.charAt(sEnd - 1) == hiraReading.charAt(rEnd - 1)) {
            sEnd--;
            rEnd--;
        }
        if (sEnd <= prefix || rEnd <= prefix) {
            return surface + "[" + hiraReading + "]";
        }
        return surface.substring(0, prefix)
                + surface.substring(prefix, sEnd) + "[" + hiraReading.substring(prefix, rEnd) + "]"
                + surface.substring(sEnd);
    }

    private record Segment(String text, boolean kanji) {
    }

    private static List<Segment> splitSegments(String surface) {
        List<Segment> out = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        boolean currentKanji = isKanjiLike(surface.charAt(0));
        for (int i = 0; i < surface.length(); i++) {
            char ch = surface.charAt(i);
            boolean kanji = isKanjiLike(ch);
            if (kanji != currentKanji && !current.isEmpty()) {
                out.add(new Segment(current.toString(), currentKanji));
                current.setLength(0);
                currentKanji = kanji;
            }
            current.append(ch);
        }
        if (!current.isEmpty()) {
            out.add(new Segment(current.toString(), currentKanji));
        }
        return out;
    }

    public static boolean isKanjiLike(char ch) {
        return (ch >= '\u4e00' && ch <= '\u9faf')
                || (ch >= '\u3400' && ch <= '\u4dbf')
                || ch == '々' || ch == 'ヶ' || ch == 'ヵ';
    }

    public static String katakanaToHiragana(String input) {
        if (input == null || input.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char ch = input.charAt(i);
            if (ch >= '\u30a1' && ch <= '\u30f6') {
                sb.append((char) (ch - 0x60));
            } else {
                sb.append(ch);
            }
        }
        return sb.toString();
    }
}
