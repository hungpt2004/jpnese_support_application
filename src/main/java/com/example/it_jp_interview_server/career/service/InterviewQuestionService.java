package com.example.it_jp_interview_server.career.service;

import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class InterviewQuestionService {
    public List<Map<String, String>> all() {
        return questions();
    }

    public List<Map<String, String>> getQuestions(String category) {
        List<Map<String, String>> all = questions();
        if (category == null || category.isBlank() || category.equalsIgnoreCase("all")) return all;
        return all.stream().filter(question -> question.get("category").equalsIgnoreCase(category)).toList();
    }

    private List<Map<String, String>> questions() {
        return List.of(
                question("IT 基礎", "これまでに使ったプログラミング言語と、その経験について教えてください。", "Hãy cho biết ngôn ngữ lập trình bạn đã sử dụng và kinh nghiệm với chúng."),
                question("IT 基礎", "チームで開発するときに大切にしていることは何ですか。", "Điều gì quan trọng với bạn khi phát triển phần mềm theo nhóm?"),
                question("IT 基礎", "これまでのプロジェクトで直面した課題と、その解決方法を教えてください。", "Hãy kể về một vấn đề trong dự án và cách bạn giải quyết."),
                question("開発", "オブジェクト指向プログラミングについて説明してください。", "Hãy giải thích lập trình hướng đối tượng."),
                question("開発", "コードレビューで指摘を受けたとき、どのように対応しますか。", "Bạn phản hồi thế nào khi nhận góp ý trong code review?"),
                question("開発", "単体テストと結合テストの違いを説明してください。", "Hãy giải thích khác nhau giữa kiểm thử đơn vị và kiểm thử tích hợp."),
                question("開発", "障害が発生したとき、原因をどのように調査しますか。", "Bạn điều tra nguyên nhân như thế nào khi xảy ra sự cố?"),
                question("クラウド", "AWSやAzureなどのクラウドサービスを使った経験を教えてください。", "Hãy chia sẻ kinh nghiệm sử dụng AWS, Azure hoặc dịch vụ cloud."),
                question("クラウド", "可用性とスケーラビリティの違いを説明してください。", "Hãy phân biệt tính sẵn sàng cao và khả năng mở rộng."),
                question("クラウド", "Dockerを使うメリットは何だと思いますか。", "Theo bạn, lợi ích của Docker là gì?"),
                question("インフラ", "サーバーのCPU使用率が急上昇した場合、どう対応しますか。", "Bạn làm gì khi mức sử dụng CPU của server tăng đột biến?"),
                question("インフラ", "データベースのバックアップと復旧について説明してください。", "Hãy giải thích việc sao lưu và khôi phục cơ sở dữ liệu."),
                question("ヘルプデスク", "ユーザーから曖昧な問い合わせを受けたとき、どう対応しますか。", "Bạn xử lý thế nào khi người dùng gửi yêu cầu chưa rõ ràng?"),
                question("ヘルプデスク", "技術に詳しくない方に問題の原因をどう説明しますか。", "Bạn giải thích nguyên nhân cho người không chuyên kỹ thuật như thế nào?"),
                question("ヘルプデスク", "複数の問い合わせが同時に来た場合、どのように優先順位をつけますか。", "Bạn sắp xếp ưu tiên ra sao khi có nhiều yêu cầu cùng lúc?"),
                question("プロジェクト管理", "納期が遅れそうな場合、どのように報告・調整しますか。", "Bạn báo cáo và điều chỉnh thế nào khi có nguy cơ trễ hạn?"),
                question("プロジェクト管理", "意見が対立したとき、どのように合意形成しますか。", "Bạn tìm tiếng nói chung như thế nào khi có bất đồng?"),
                question("プロジェクト管理", "見積もりと実績に差が出た場合、どう改善しますか。", "Bạn cải thiện gì khi thời gian ước tính và thực tế khác nhau?"),
                question("日本で働く", "日本で働きたい理由を教えてください。", "Hãy cho biết lý do bạn muốn làm việc tại Nhật."),
                question("日本で働く", "日本語での報告・連絡・相談をどのように実践していますか。", "Bạn thực hiện báo cáo, liên lạc, trao đổi bằng tiếng Nhật như thế nào?"),
                question("日本で働く", "日本の職場文化について、どのように理解していますか。", "Bạn hiểu thế nào về văn hóa nơi làm việc ở Nhật?"),
                question("日本で働く", "入社後、どのようなエンジニアになりたいですか。", "Sau khi vào công ty, bạn muốn trở thành kỹ sư như thế nào?"),

                // 新卒・学生面接 (Bộ câu hỏi phỏng vấn sinh viên & tốt nghiệp đi Nhật)
                question("新卒・学生面接", "自己紹介をお願いします。",
                        "Hãy giới thiệu về bản thân bạn (Tên, tuổi, quê quán, trường đại học, năng lực Nhật/Anh, dự án tốt nghiệp, điểm mạnh/yếu, lý do chọn công ty).",
                        "Cấu trúc chuẩn 1 phút: Tên/Tuổi/Quê quán/Đại học → Trình độ tiếng Nhật & tiếng Anh → Dự án tốt nghiệp nổi bật → Điểm mạnh & điểm yếu → Lý do chọn công ty và lời chào kết よろしくお願いいたします。"),
                question("新卒・学生面接", "あなたの強みと弱み（長所・短所）は何ですか。それが分かるエピソードと、仕事にどう生かすかを教えてください。",
                        "Điểm mạnh và điểm yếu của bạn là gì? Kèm câu chuyện thực tế và cách vận dụng trong công việc.",
                        "Điểm mạnh: tự tìm hiểu, thử thách cái mới, lập kế hoạch trước khi làm, chủ động hỏi senpai & ghi memo kỹ. Điểm yếu (VD: hơi hồi hộp khi nói trước đám đông) luôn đi kèm cách khắc phục (liệt kê ý chính trước, nói từ kết luận dựa trên sự thật)."),
                question("新卒・学生面接", "1年後、5年後、10年後にどう成長していたいですか。",
                        "Sau 1 năm, 5 năm và 10 năm nữa bạn muốn phát triển bản thân như thế nào?",
                        "1 năm: làm quen phong cách làm việc Nhật, nâng cao tiếng Nhật & lập trình để tự làm tác vụ cơ bản. 5 năm: thành thạo chuyên môn, tự giải quyết vấn đề & hỗ trợ kohai. 10 năm: phát triển năng lực quản lý team và gắn bó lâu dài."),
                question("新卒・学生面接", "日本語学校（KAIZENなど）で何を勉強していますか。入る前と今で何が変わりましたか。",
                        "Bạn đang học gì ở trường tiếng Nhật? Trước và sau khi vào học có gì thay đổi?",
                        "Nhấn mạnh không chỉ học 4 kỹ năng tiếng Nhật mà còn học giao tiếp thực tế và tác phong công sở Nhật (マナー). Thay đổi từ học thuộc ngữ pháp sang tư duy 'truyền đạt sao cho đối phương dễ hiểu' và bình tĩnh hơn khi nói trước mọi người."),
                question("新卒・学生面接", "日本の会社とベトナムの会社の特徴は何だと思いますか。何が同じで、何が違いますか。",
                        "Đặc trưng công ty Nhật và Việt Nam là gì? Điểm giống và điểm khác nhau?",
                        "Giống: đều coi trọng teamwork và cung cấp dịch vụ tốt cho khách hàng. Khác: Nhật chú trọng xác nhận kỹ trước khi làm (仕事を始める前の確認), tuân thủ quy tắc, chất lượng và đúng giờ hơn."),
                question("新卒・学生面接", "学生と社会人とでは、何が違うと思いますか。",
                        "Theo bạn sinh viên và người đi làm (社会人) khác nhau ở điểm nào?",
                        "Sinh viên học cho bản thân là chính. Người đi làm phải nghĩ cho team, công ty và khách hàng; một lỗi nhỏ của mình có thể ảnh hưởng đến công việc của người khác nên cần hành động có trách nhiệm (責任を持って行動する)."),
                question("新卒・学生面接", "どうして日本や日本語学校（KAIZENなど）で学び、働くことを選びましたか。",
                        "Tại sao bạn chọn học ở trường tiếng Nhật và sang Nhật làm việc?",
                        "Vì nhận ra chỉ biết kiến thức tiếng Nhật là chưa đủ để làm việc tại Nhật; cần rèn phản xạ hội thoại thực tế, văn hóa làm việc, quy trình đảm bảo chất lượng và tinh thần trách nhiệm theo nhóm."),
                question("新卒・学生面接", "中国や韓国ではなく、どうして日本を選んだのですか。",
                        "Tại sao bạn lại chọn Nhật Bản mà không phải Trung Quốc hay Hàn Quốc?",
                        "Thể hiện sự chuẩn bị dài hạn và quyết tâm rõ ràng: từ khi còn học đại học đã định hướng phát triển sự nghiệp gắn với kỹ thuật, chất lượng và môi trường làm việc Nhật Bản."),
                question("新卒・学生面接", "日本のどの地域・どんな会社で、どのような仕事をしたいですか。志望理由も教えてください。",
                        "Bạn dự định làm ở khu vực nào, công ty như thế nào, công việc gì và tại sao chọn công ty đó?",
                        "Nêu rõ địa điểm dự kiến, lĩnh vực sản phẩm/dịch vụ của công ty và lý do kiến thức IT của bạn phù hợp để kết hợp phát triển hệ thống/sản phẩm thực tế của doanh nghiệp."),
                question("新卒・学生面接", "将来の夢や仕事での目標は何ですか。",
                        "Ước mơ tương lai và mục tiêu nghề nghiệp của bạn là gì?",
                        "Trở thành kỹ sư được đồng nghiệp tin tưởng ('この人に任せれば大丈夫') — vừa vững chuyên môn vừa làm tốt 報連相 (báo cáo–liên lạc–thảo luận)."),
                question("新卒・学生面接", "あなたが仕事をするときに一番大切にしたいことは何ですか。",
                        "Khi làm việc, điều bạn muốn coi trọng nhất là gì?",
                        "Không giữ thắc mắc một mình ('分からないことをそのままにしないこと'): tự tìm hiểu trước, khi hỏi senpai cần trình bày rõ mình đã tra cứu gì và ghi memo lại để không hỏi lặp lại."),
                question("新卒・学生面接", "日本で働くことについて、どんな期待と不安がありますか。不安をどう克服しますか。",
                        "Bạn có kỳ vọng và lo lắng gì khi làm việc tại Nhật? Cách khắc phục lo lắng đó?",
                        "Kỳ vọng: học quy trình giữ chất lượng và làm việc nhóm chuẩn Nhật. Lo lắng: giao tiếp chuyên môn tốc độ nhanh bằng tiếng Nhật. Khắc phục: không im lặng khi chưa hiểu, chủ động xác nhận lại và học mỗi ngày."),
                question("新卒・学生面接", "あなたのキャリアプランを教えてください。",
                        "Hãy chia sẻ kế hoạch phát triển sự nghiệp (Career Plan) của bạn.",
                        "3 năm đầu: vững tiếng Nhật và nền tảng công việc, tự hoàn thành nhiệm vụ được giao. Tiếp theo: tham gia thiết kế, phối hợp nhóm và hướng dẫn đàn em."),
                question("新卒・学生面接", "日本の会社で、どのようにキャリアアップしたいですか。",
                        "Bạn muốn thăng tiến / phát triển sự nghiệp tại công ty Nhật như thế nào?",
                        "Điểm cộng lớn tại Nhật: định nghĩa Career-up không chỉ là lên chức (役職を上げる) mà là tăng số công việc được tin tưởng giao phó (任せてもらえる仕事を増やすこと)."),
                question("新卒・学生面接", "日本の会社で働くとき、どのように会社に貢献できると思いますか。",
                        "Khi làm việc ở công ty Nhật, bạn nghĩ mình có thể đóng góp gì cho công ty?",
                        "Kết nối nền tảng kỹ thuật hiện có (Backend/Frontend/Mobile) cùng thái độ điều tra nguyên nhân đến cùng khi có lỗi, trước hết học nhanh quy trình công ty để sớm đóng góp cho team."),
                question("新卒・学生面接", "日本ではどのくらい長く働きたいですか。その理由も教えてください。",
                        "Bạn muốn làm việc tại Nhật trong bao lâu và vì sao?",
                        "Muốn làm việc lâu dài nhất có thể (hoặc 10–20 năm) để hiểu sâu công việc, trở thành kỹ sư nòng cốt không thể thiếu của công ty và tích lũy kinh nghiệm thực tiễn."),
                question("新卒・学生面接", "日本に行ったら、生活や文化面でどんなことを体験したいですか。",
                        "Khi sang Nhật bạn muốn trải nghiệm điều gì về văn hóa, địa phương và cuộc sống?",
                        "Tìm hiểu trước đặc sản, địa danh hoặc văn hóa khu vực nơi công ty đặt trụ sở (VD: Ibaraki, Miyagi, Tokyo...) để cho thấy bạn thực sự quan tâm tới nơi mình sẽ sống và gắn bó."),
                question("新卒・学生面接", "前の仕事を数か月で退職して日本語を勉強した理由は何ですか。短すぎませんか。",
                        "Vì sao bạn nghỉ công việc trước chỉ sau vài tháng để học tiếng Nhật? Như vậy có quá ngắn không?",
                        "Khẳng định công ty cũ không có vấn đề tiêu cực; nghỉ vì muốn đầu tư toàn tâm cho định hướng dài hạn với IT/sản xuất tại Nhật và cam kết gắn bó lâu dài ở công ty tiếp theo."),

                // 新卒・性格・価値観 (Tính cách, thái độ làm việc & xử lý tình huống)
                question("新卒・性格・価値観", "プロジェクト開発で一番大切なことは何ですか。意見が合わない人がいたらどうしますか。",
                        "Điều quan trọng nhất khi phát triển dự án là gì? Nếu có thành viên phản đối thì xử lý thế nào?",
                        "Đặt mục tiêu chung (tạo sản phẩm dễ dùng cho người dùng) lên trên cái tôi; lắng nghe lý do của người phản đối, so sánh ưu–nhược điểm để cả nhóm cùng đồng thuận."),
                question("新卒・性格・価値観", "日本で働く上で、一番難しいと感じそうなことは何ですか。",
                        "Bạn nghĩ điều gì sẽ là khó khăn nhất khi làm việc tại Nhật?",
                        "Thích nghi với tốc độ giao tiếp chuyên môn bằng tiếng Nhật và thói quen xác nhận nhiều bước; nêu rõ cách bạn chuẩn bị để vượt qua."),
                question("新卒・性格・価値観", "日本の会社で働く上で大切なことは何ですか。その中で一番大切なものは何ですか。",
                        "Khi làm việc ở công ty Nhật, điều gì quan trọng và điều gì quan trọng nhất?",
                        "Trả lời theo thứ tự rõ ràng: quan trọng nhất là sự tin tưởng (信頼). Để tạo tin tưởng cần đúng giờ, giữ lời hứa và thực hiện tốt 報連相 trong cả những việc nhỏ."),
                question("新卒・性格・価値観", "日本の職場のマナーや文化について、大切だと思うことを教えてください。",
                        "Bạn thấy tác phong (マナー) và văn hóa nơi làm việc nào của Nhật là quan trọng nhất?",
                        "Nhấn mạnh đúng giờ (時間を守る), 報連相 sớm khi có vấn đề thay vì tự ôm một mình, và báo cáo những điều nhỏ kịp thời để đồng nghiệp yên tâm."),
                question("新卒・性格・価値観", "チームで働くときに一番大切だと思うことは何ですか。",
                        "Theo bạn, khi làm việc theo nhóm điều gì là quan trọng nhất?",
                        "Chia sẻ thông tin minh bạch (情報を共有する) và lắng nghe ý kiến lẫn nhau một cách tôn trọng để cả team cùng tiến bộ."),
                question("新卒・性格・価値観", "入社したらまず挑戦してみたいことは何ですか。",
                        "Sau khi vào công ty, điều đầu tiên bạn muốn thử thách là gì?",
                        "Bước 1: nắm vững cách làm việc chuẩn của công ty. Bước 2: tự hoàn thành việc được senpai hướng dẫn. Bước 3: chủ động tìm điểm bất cập để đề xuất cải tiến (改善)."),
                question("新卒・性格・価値観", "上司から厳しい指示や注意を受けたとき、どう対応しますか。",
                        "Khi nhận chỉ thị nghiêm khắc hoặc lời nhắc nhở từ cấp trên, bạn sẽ phản ứng thế nào?",
                        "Tư duy 3 bước: Nhận phản hồi bình tĩnh → Suy nghĩ tìm nguyên nhân từ phía mình để sửa không lặp lại → Xác nhận lại với cấp trên nếu còn điểm chưa rõ."),
                question("新卒・性格・価値観", "チームワークと個人の成果、どちらを重視しますか。",
                        "Bạn coi trọng tinh thần đồng đội (Teamwork) hay thành tích cá nhân hơn?",
                        "Chọn Teamwork (phù hợp văn hóa Nhật): công việc công ty cần sự phối hợp nhiều người, đồng thời khẳng định trách nhiệm cá nhân để kết quả của mình đóng góp vào thành công chung."),
                question("新卒・性格・価値観", "尊敬する人物は誰ですか。その理由も教えてください。",
                        "Người bạn kính trọng nhất là ai và vì sao?",
                        "Không cần kể tiểu sử dài dòng; tập trung theo mạch: Người đó là ai (VD: bố/mẹ/thầy) → Hành động bền bỉ của họ → Ảnh hưởng tích cực tới cách bạn suy nghĩ và hành động."),
                question("新卒・性格・価値観", "日本語でのコミュニケーションで難しいと感じる場面はどんなときですか。",
                        "Trong giao tiếp tiếng Nhật, bạn thấy tình huống nào khó nhất?",
                        "Khi đối phương giải thích chi tiết công việc có nhiều từ chuyên môn hoặc nói nhanh; cách xử lý là không đoán mò mà lịch sự hỏi xác nhận lại ngay."),
                question("新卒・性格・価値観", "残業や休日出勤についてどう考えていますか。",
                        "Bạn suy nghĩ thế nào về việc làm thêm giờ (tăng ca) hoặc làm việc ngày nghỉ?",
                        "Thể hiện tinh thần hợp tác khi team gặp sự cố khẩn cấp, đồng thời nhấn mạnh ý thức quản lý thời gian để làm việc hiệu quả ngay trong giờ hành chính."),
                question("新卒・性格・価値観", "将来、ベトナムと日本だけでなくグローバルに活躍できるエンジニアになりたい理由と役割を教えてください。",
                        "Vì sao bạn muốn trở thành kỹ sư Global và muốn đảm nhận vai trò gì?",
                        "Nêu mong muốn sử dụng cả tiếng Nhật và tiếng Anh để làm cầu nối giữa thị trường/người dùng thực tế với đội ngũ phát triển kỹ thuật."),
                question("新卒・性格・価値観", "日本の仕事の進め方やコミュニケーションがベトナムと違う場面に直面したら、どう適応しますか。",
                        "Nếu gặp khác biệt về cách làm việc hoặc giao tiếp giữa Nhật và Việt Nam, bạn sẽ thích nghi thế nào?",
                        "Không phủ nhận sự khác biệt; chủ động hỏi lý do và cách làm của đồng nghiệp Nhật, chia sẻ góc nhìn nhẹ nhàng và linh hoạt điều chỉnh qua giao tiếp hằng ngày."),
                question("新卒・性格・価値観", "開発や研究の中で一番大きな失敗・壁にぶつかった経験と、乗り越えた方法を教えてください。",
                        "Kể về thất bại hoặc rào cản lớn nhất trong quá trình học/nghiên cứu/làm việc và cách bạn vượt qua.",
                        "Ví dụ chuẩn: làm sản phẩm theo góc nhìn chủ quan nên demo khó hiểu → thu thập phản hồi người dùng thực tế → cùng team cải tiến giao diện để đặt mình vào vị trí khách hàng."),
                question("新卒・性格・価値観", "物事がうまくいかなかった時、まず何から始めますか。",
                        "Khi mọi việc không diễn ra như ý, bạn sẽ bắt đầu từ đâu?",
                        "Bình tĩnh kiểm tra tình trạng và dữ liệu hiện tại → Khoanh vùng nguyên nhân và đặt giả thuyết (仮説を立てる) → Trình bày giả thuyết đó để hỏi ý kiến senpai/cấp trên."),
                question("新卒・性格・価値観", "入社後、自分の希望と違う部署や新しい分野を任されたらどうしますか。",
                        "Nếu sau khi vào công ty bạn được phân vào bộ phận khác nguyện vọng hoặc mảng hoàn toàn mới thì sao?",
                        "Đón nhận tích cực như cơ hội hiểu sâu hơn về toàn bộ hoạt động công ty; học từ cơ bản và tận dụng kiến thức IT/phân tích sẵn có để đóng góp."),
                question("新卒・性格・価値観", "ストレスを感じた時は、どうやって解消しますか。",
                        "Khi cảm thấy căng thẳng (stress), bạn giải tỏa bằng cách nào?",
                        "Tạm rời màn hình máy tính, vận động nhẹ hoặc nghe nhạc để cân bằng lại tinh thần (気分転換), sau đó quay lại làm việc tập trung và điềm tĩnh."),
                question("新卒・性格・価値観", "プロジェクトでリーダーを担当することはありますか。リーダーとして一番難しいことは何ですか。",
                        "Bạn có hay làm Team Leader không? Điều khó nhất khi làm Leader là gì?",
                        "Nêu quan điểm Leader không chỉ giỏi kỹ thuật mà cần giữ bình tĩnh, hỗ trợ thành viên phát huy năng lực và dung hòa các ý kiến trái chiều một cách tôn trọng."),
                question("新卒・性格・価値観", "周りの人から、あなたはどんな人だと言われますか。",
                        "Những người xung quanh nhận xét bạn là người như thế nào?",
                        "Thường được nhận xét là ham học hỏi, tò mò với công nghệ mới, tự tìm hiểu trước khi hỏi và hòa đồng giúp kết nối mọi người trong nhóm."),

                // 新卒・IT・卒業研究 (Kiến thức IT, Thực tập & Đồ án tốt nghiệp)
                question("新卒・IT・卒業研究", "どんな技術やソフトが使えますか。どれくらい勉強・実務で使って、何ができますか。",
                        "Bạn sử dụng được công nghệ/phần mềm nào? Đã học và dùng bao lâu, có thể làm được gì?",
                        "Liệt kê rõ ngôn ngữ/framework (VD: Java, JavaScript, Node.js, React, Flutter), DB (MySQL, MongoDB), Cloud (AWS, Cloudinary) và nêu ví dụ cụ thể bạn đã làm (API, auth, tối ưu hiệu năng, AI, IoT)."),
                question("新卒・IT・卒業研究", "ベトナムでのインターンシップや開発経験で、何を学びましたか。",
                        "Bạn đã làm gì và học được gì qua quá trình thực tập hoặc làm việc IT tại Việt Nam?",
                        "Nhấn mạnh kỹ năng thực tế: sửa lỗi UI, tối ưu hiệu năng, xử lý thay đổi API, cách team vận hành, tham gia họp, lắng nghe góc nhìn đồng nghiệp và ghi memo."),
                question("新卒・IT・卒業研究", "学生時代に一番力を入れたこと（ガクチカ）は何ですか。",
                        "Trong quãng thời gian đại học, điều bạn nỗ lực nhất là gì?",
                        "Dùng mạch kể STAR: ngoài việc học trên lớp còn chủ động tìm cơ hội thực tập/dự án thực tế để rèn cả lập trình lẫn kỹ năng phối hợp cùng đồng đội."),
                question("新卒・IT・卒業研究", "課題を進める際の工夫や、効率よく進めるための考え方を教えてください。",
                        "Bạn có cách suy nghĩ hay sáng tạo gì giúp công việc đạt hiệu quả tốt hơn?",
                        "Làm rõ mục tiêu trước khi bắt tay làm (目的を明確にする), cởi mở tiếp thu phương pháp tốt hơn thay vì rập khuôn cách cũ, và nhìn vấn đề từ nhiều góc độ."),
                question("新卒・IT・卒業研究", "周りの人と協力して何かを成し遂げた経験（卒業研究・チーム開発）を教えてください。",
                        "Hãy kể một trải nghiệm phối hợp cùng nhóm (trong đồ án tốt nghiệp hoặc dự án) để đạt kết quả tốt.",
                        "Nêu rõ quy mô nhóm (VD: 4 người), vấn đề kỹ thuật gặp phải (VD: hiển thị hơn 10.000 bản ghi bị chậm), cách bạn thảo luận với thành viên Backend/Frontend để tối ưu và hoàn thành đúng hạn."),
                question("新卒・IT・卒業研究", "リレーショナルデータベース（RDB）とNoSQLの違いを簡単に説明してください。",
                        "Hãy giải thích ngắn gọn sự khác nhau giữa cơ sở dữ liệu quan hệ (RDB) và NoSQL.",
                        "RDB (MySQL, PostgreSQL) lưu dạng bảng với cấu trúc chặt chẽ (schema cố định), mạnh về tính toàn vẹn giao dịch; NoSQL (MongoDB) linh hoạt cấu trúc dữ liệu (document/key-value), dễ mở rộng với dữ liệu phi cấu trúc."),
                question("新卒・IT・卒業研究", "これまで取り組んだプロジェクトの構成（FE・BE・DB・AI・Deploy・Git）を説明してください。",
                        "Hãy giải thích kiến trúc và vai trò của bạn trong các dự án bạn đã làm (Frontend, Backend, Database, AI, Deploy, Source Control).",
                        "Chuẩn bị sơ đồ miệng ngắn gọn cho 1–2 dự án tiêu biểu: Mục tiêu hệ thống → Công nghệ FE/BE/DB → Tích hợp AI/Third-party → Quy trình Git & Deploy → Điểm bạn nỗ lực nhất.")
        );
    }

    private Map<String, String> question(String category, String japanese, String vietnamese) {
        return question(category, japanese, vietnamese, coachingTip(category));
    }

    private Map<String, String> question(String category, String japanese, String vietnamese, String customTip) {
        return Map.of(
                "category", category,
                "japanese", japanese,
                "vietnamese", vietnamese,
                "tip", (customTip == null || customTip.isBlank()) ? coachingTip(category) : customTip
        );
    }

    private String coachingTip(String category) {
        return switch (category) {
            case "開発" ->
                    "Nêu rõ phần việc của chính bạn, cách kiểm chứng kết quả và điều bạn học được. Khi nói về code review, thể hiện thái độ tiếp nhận góp ý và cùng nâng chất lượng sản phẩm.";
            case "クラウド", "インフラ" ->
                    "Trình bày cách kiểm tra theo thứ tự: phạm vi ảnh hưởng → log/metrics → giả thuyết → biện pháp an toàn. Đừng quên báo cáo tiến độ và phương án khôi phục.";
            case "ヘルプデスク" ->
                    "Cho thấy bạn biết lắng nghe, xác nhận lại vấn đề bằng lời dễ hiểu, ưu tiên theo mức độ ảnh hưởng và cập nhật cho người dùng đến khi xử lý xong.";
            case "プロジェクト管理" ->
                    "Nói về việc chia sẻ rủi ro sớm, đưa ra dữ kiện và phương án thay vì chỉ báo vấn đề. Nhấn mạnh phối hợp và thống nhất kỳ vọng với các bên.";
            case "日本で働く" ->
                    "Trả lời chân thật, cụ thể và khi phù hợp hãy nhắc đến 報連相 (báo cáo–liên lạc–trao đổi), tinh thần làm việc nhóm và mong muốn đóng góp lâu dài.";
            case "新卒・学生面接" ->
                    "Giữ thái độ khiêm tốn, cầu tiến của sinh viên mới tốt nghiệp: nói kết luận trước, nêu trải nghiệm học tập/thực tập thật và thể hiện rõ quyết tâm gắn bó lâu dài tại Nhật.";
            case "新卒・性格・価値観" ->
                    "Nhà tuyển dụng Nhật đánh giá cao sự trung thực, tinh thần lắng nghe (素直さ), chủ động tìm hiểu trước khi hỏi và đặt thành quả của team lên hàng đầu.";
            case "新卒・IT・卒業研究" ->
                    "Giải thích dễ hiểu kể cả với người phỏng vấn không chuyên sâu tech: nêu rõ bài toán, công nghệ bạn trực tiếp code, cách giải quyết bug và bài học rút ra.";
            default ->
                    "Bắt đầu bằng kết luận ngắn gọn, sau đó đưa một ví dụ thật theo trình tự tình huống → hành động của bạn → kết quả. Nêu điều bạn học được, không phóng đại hay đổ lỗi.";
        };
    }
}
