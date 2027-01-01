package com.example.it_jp_interview_server.kaiwa.service;

import com.example.it_jp_interview_server.kaiwa.domain.KaiwaRoom;
import com.example.it_jp_interview_server.kaiwa.service.KaiwaService.CelebrityProfile;
import com.example.it_jp_interview_server.kaiwa.service.KaiwaService.TopicCard;

import java.security.SecureRandom;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Curated Kaiwa VIP mentor profiles and JLPT N5-N1 starter topic cards.
 */
final class KaiwaCatalog {
    static final List<CelebrityProfile> CELEBRITIES = List.of(
            new CelebrityProfile(
                    "kenji-sensei",
                    "Kenji Takahashi (Tech Lead Tokyo)",
                    "高橋 健二",
                    "Cựu Engineering Manager tại Shibuya · KOL IT Nhật",
                    "Phỏng vấn IT, Horenso & Kaiwa công sở",
                    "N3–N1",
                    4.9,
                    1280,
                    60,
                    "👨‍💻",
                    "#4f46e5",
                    "こんにちは！高橋健二です。今日はITの現場で使う日本語や面接の練習をリラックスして話しましょう！",
                    "こんにちは！たかはしけんじです。きょうはITのげんばでつかうにほんごやめんせつのれんしゅうをリラックスしてはなしましょう！",
                    "Xin chào! Mình là Kenji Takahashi. Hôm nay hãy thoải mái luyện tiếng Nhật thực chiến trong ngành IT và phỏng vấn nhé!",
                    List.of(
                            "なるほど、とても分かりやすい説明ですね！もう少し詳しく教えていただけますか？",
                            "素晴らしい取り組みですね。チームで進める際に気をつけたことは何ですか？",
                            "自然な日本語ですよ！語尾を『〜いたしました』にするとさらにプロらしくなります。"
                    )
            ),
            new CelebrityProfile(
                    "sakura-caster",
                    "Sakura Mizuki (Phát thanh viên NHK / MC)",
                    "水木 さくら",
                    "MC truyền hình & Giảng viên phát âm Tokyo chuẩn",
                    "Chỉnh ngữ điệu (Intonation) & Kính ngữ tự nhiên",
                    "N4–N1",
                    5.0,
                    940,
                    75,
                    "🎙️",
                    "#db2777",
                    "はじめまして、水木さくらです！きれいな発音と聞き取りやすい話し方を一緒に楽しく練習しましょうね。",
                    "はじめまして、みずきさくらです！きれいなはつおんとききとりやすいはなしかたをいっしょにたのしくれんしゅうしましょうね。",
                    "Rất vui được gặp bạn, mình là Sakura Mizuki! Hãy cùng luyện phát âm chuẩn Tokyo và cách nói chuyện truyền cảm nhé.",
                    List.of(
                            "発音がとてもきれいですね！今のフレーズは日本人そのものでしたよ。",
                            "素晴らしいです！次は『結論から申し上げますと』を使って話してみましょうか。",
                            "リラックスできていて良いテンポですよ。普段どんな日本の動画を見ていますか？"
                    )
            ),
            new CelebrityProfile(
                    "ryo-youtuber",
                    "Ryo Yamada (YouTuber 450K Sub)",
                    "山田 りょう",
                    "YouTuber văn hóa Việt–Nhật · Sống tại Osaka",
                    "Kaiwa đời sống Kansai, du lịch & kết bạn Nhật",
                    "N5–N2",
                    4.8,
                    2150,
                    45,
                    "🎬",
                    "#ea580c",
                    "やっほー！大阪のりょうです！日本の日常会話とか関西弁も交えて楽しくおしゃべりしよう！",
                    "やっほー！おおさかのりょうです！にほんのにちじょうかいわとかかんさいべんもまじえてたのしくおしゃべりしよう！",
                    "Yahho! Mình là Ryo ở Osaka đây! Cùng tám chuyện đời sống Nhật Bản và thêm chút tiếng Kansai cho vui nhé!",
                    List.of(
                            "おおー、めっちゃいいやん！日本に来たらぜひ大阪にも遊びに来てな！",
                            "わかるわかる！その話おもしろいね。ベトナムでは週末よく何をして過ごすの？",
                            "その日本語、自然でバッチリ！もし友達と話すなら『〜じゃん』も使えるよ。"
                    )
            ),
            new CelebrityProfile(
                    "haruka-hr",
                    "Haruka Sato (Giám đốc Tuyển dụng Tokyo)",
                    "佐藤 はるか",
                    "HRBP tại tập đoàn SaaS Nhật · Mentor Shinsotsu",
                    "Mô phỏng phỏng vấn thật & Gakuchika",
                    "N2–N1",
                    4.9,
                    690,
                    90,
                    "💼",
                    "#0d9488",
                    "お時間ありがとうございます、佐藤と申します。本日は本番の面接のような雰囲気で楽しく確認していきましょう。",
                    "おじかんありがとうございます、さとうともうします。ほんじつはほんばんのめんせつのようなふんいきでたのしくかくにんしていきましょう。",
                    "Cảm ơn bạn đã dành thời gian, tôi là Haruka Sato. Hôm nay chúng ta hãy luyện tập trong bầu không khí phỏng vấn thực tế nhé.",
                    List.of(
                            "志望動機に一貫性があって好印象です。入社後の目標を一言で言うと何ですか？",
                            "具体的な数字が入るとさらに説得力が増しますよ。とても良い着眼点ですね。",
                            "敬語の使い方が丁寧ですね。その調子なら日本の企業でもしっかり伝わります。"
                    )
            ),
            new CelebrityProfile(
                    "yuto-anime",
                    "Yuto Kurosawa (Diễn viên lồng tiếng)",
                    "黒沢 ユウト",
                    "Seiyuu Indie & Huấn luyện viên đọc diễn cảm",
                    "Hội thoại Anime, phản xạ nhanh & biểu cảm",
                    "N5–N3",
                    4.9,
                    1520,
                    50,
                    "🎧",
                    "#7c3aed",
                    "よお！声優のユウトだ！アニメのセリフみたいに感情を込めて日本語を話してみようぜ！",
                    "よお！せいゆうのユウトだ！アニメのセリフみたいにかんじょうをこめてにほんごをはなしてみようぜ！",
                    "Yo! Mình là diễn viên lồng tiếng Yuto! Hãy thử nói tiếng Nhật đầy cảm xúc như lời thoại anime xem nào!",
                    List.of(
                            "いいね、今の声のトーン最高だよ！すごく感情が伝わってきた！",
                            "おっ、語彙力あるね！好きな日本のアニメやキャラは誰かな？",
                            "もう少しゆっくり区切って発音すると、さらにカッコよく聞こえるよ！"
                    )
            ),
            new CelebrityProfile(
                    "minh-senpai",
                    "Minh Anh (Bridge SE tại Tokyo)",
                    "ミンアン先輩",
                    "8 năm làm BrSE tại Nhật · Thông thạo Nhật–Việt",
                    "Giải cứu người mới nói ngượng & sửa lỗi sai Việt-Nhật",
                    "N5–N2",
                    4.9,
                    1830,
                    40,
                    "🌸",
                    "#2563eb",
                    "よろしくね！最初は間違えても全然大丈夫だよ。日本語とベトナム語を混ぜながらゆっくり話そう！",
                    "よろしくね！さいしょはまちがえてもぜんぜんだいじょうぶだよ。にほんごとベトナムごをまぜながらゆっくりはなそう！",
                    "Rất vui được đồng hành cùng bạn! Mới đầu có nói nhầm cũng hoàn toàn không sao đâu, cứ nói từ từ kết hợp Nhật–Việt nha!",
                    List.of(
                            "Câu vừa rồi ý chuẩn rồi đó! Mình thử nói ngắn gọn lại theo kiểu người Nhật hay dùng nhé.",
                            "すごい！今日覚えた表現をもう一つ別の文でも使ってみようか？",
                            "Phản xạ của bạn nhanh hơn hẳn rồi đấy! Tiếp tục nói về dự án hoặc sở thích của bạn nhé."
                    )
            )
    );

    static final List<TopicCard> TOPICS = List.of(
            new TopicCard("intro", "N5", "Làm quen & Giới thiệu", "自己紹介",
                    "お名前や趣味、今勉強していることを教えてください。",
                    "おなまえやしゅみ、いまべんきょうしていることをおしえてください。",
                    "Hãy giới thiệu tên, sở thích và điều bạn đang học hiện tại."),
            new TopicCard("weekend", "N4", "Cuối tuần của bạn", "週末の過ごし方",
                    "休みの日はよくどこへ行ったり、何をしたりしますか。",
                    "やすみのひはよくどこへいったり、なにをしたりしますか。",
                    "Ngày nghỉ bạn thường đi đâu hoặc làm gì?"),
            new TopicCard("japan-food", "N4", "Ẩm thực Nhật Bản", "日本のグルメ",
                    "好きな日本料理は何ですか。作ってみたい料理はありますか。",
                    "すきなにほんりょうりはなんですか。つくってみたいりょうりはありますか。",
                    "Bạn thích món ăn Nhật nào? Có món nào muốn tự nấu thử không?"),
            new TopicCard("it-team", "N3", "Làm việc nhóm IT", "ITチーム開発",
                    "チームで開発するとき、報連相で大切にしていることは何ですか。",
                    "チームでかいはつするとき、ほうれんそうでたいせつにしていることはなんですか。",
                    "Khi phát triển phần mềm theo nhóm, bạn coi trọng điều gì trong Horenso?"),
            new TopicCard("study-method", "N3", "Bí quyết học tiếng Nhật", "勉強の工夫",
                    "日本語を覚えるために、毎日どんな工夫をしていますか。",
                    "にほんごをおぼえるために、まいにちどんなくふうをしていますか。",
                    "Để nhớ tiếng Nhật tốt hơn, mỗi ngày bạn áp dụng cách học nào?"),
            new TopicCard("interview", "N2", "Mô phỏng phỏng vấn", "面接ロールプレイ",
                    "日本で働きたい理由と、あなたの強みを1分で教えてください。",
                    "にほんではたらきたいりゆうと、あなたのつよみをいっぷんでおしえてください。",
                    "Hãy trình bày lý do muốn làm việc tại Nhật và điểm mạnh trong 1 phút."),
            new TopicCard("keigo", "N2", "Kính ngữ công sở", "ビジネス敬語",
                    "お客様や上司に予定変更をお願いするとき、どう伝えますか。",
                    "おきゃくさまやじょうしによていへんこうをおねがいするとき、どうつたえますか。",
                    "Khi nhờ sếp hoặc khách hàng đổi lịch hẹn, bạn sẽ nói thế nào?"),
            new TopicCard("ai-future", "N1", "AI & Kỹ sư tương lai", "AI時代のエンジニア",
                    "生成AIが普及する中、エンジニアに求められる価値は何だと思いますか。",
                    "せいせいAIがふきゅうするなか、エンジニアにもとめられるかちはなんだとおもいますか。",
                    "Trong bối cảnh AI tạo sinh phổ biến, giá trị cốt lõi của kỹ sư là gì?")
    );

    private KaiwaCatalog() {
    }

    static CelebrityProfile findCelebrityOrDefault(String code) {
        return CELEBRITIES.stream()
                .filter(c -> c.code().equals(code))
                .findFirst()
                .orElse(CELEBRITIES.get(0));
    }

    static Map<String, Object> celebrityMap(CelebrityProfile c) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("code", c.code());
        map.put("name", c.name());
        map.put("nameJa", c.nameJa());
        map.put("role", c.role());
        map.put("specialty", c.specialty());
        map.put("jlptFocus", c.jlptFocus());
        map.put("rating", c.rating());
        map.put("sessionsCount", c.sessionsCount());
        map.put("feePer15Min", c.feePer15Min());
        map.put("avatarEmoji", c.avatarEmoji());
        map.put("accentColor", c.accentColor());
        map.put("greetingJa", c.greetingJa());
        map.put("greetingReading", c.greetingReading());
        map.put("greetingVi", c.greetingVi());
        return map;
    }

    static TopicCard pickTopicForRoom(KaiwaRoom room) {
        if (room != null && room.getTopic() != null && !room.getTopic().isBlank()) {
            for (TopicCard card : TOPICS) {
                if (card.title().equalsIgnoreCase(room.getTopic().trim())) {
                    return card;
                }
            }
        }
        String level = room == null ? "N3" : room.getJlptLevel();
        List<TopicCard> matching = TOPICS.stream()
                .filter(t -> t.level().equalsIgnoreCase(level))
                .toList();
        List<TopicCard> pool = matching.isEmpty() ? TOPICS : matching;
        long seed = room != null && room.getId() != null ? Math.abs(room.getId()) : 0L;
        return pool.get((int) (seed % pool.size()));
    }

    static TopicCard pickRandomTopic(String level, SecureRandom random) {
        List<TopicCard> matching = TOPICS.stream()
                .filter(t -> t.level().equalsIgnoreCase(level))
                .toList();
        List<TopicCard> pool = matching.isEmpty() ? TOPICS : matching;
        return pool.get(random.nextInt(pool.size()));
    }
}
