/* =====================================================================
   KOTOBA QUIZLET PLUS + ANKI STUDIO
   Features:
   - Built-in Kanji -> Han Viet dictionary (500+ JLPT & IT Kanji)
   - Anki SM-2 Spaced Repetition helpers & live interval predictor
   - Star/Bookmark hard words & inline Han Viet editor
   - Mode 1: Learn (Adaptive Quizlet Plus: Unseen -> MCQ -> Write -> Mastered)
   - Mode 2: Listening Dictation (Nghe chep chinh ta, TTS speed 0.75x/1x/1.25x)
   - Mode 3: Kanji -> Hiragana Typing (with optional Han Viet + meaning hint)
   - Mode 4: Test Generator (MCQ / True-False / Dictation / Kanji->Hira / Meaning)
   ===================================================================== */

(function () {
  "use strict";

  // High-frequency JLPT N5-N1 & Japanese IT Kanji -> Han Viet map
  const KANJI_HAN_VIET = {
    // Core / People / Time
    "一":"NHẤT","二":"NHỊ","三":"TAM","四":"TỨ","五":"NGŨ","六":"LỤC","七":"THẤT","八":"BÁT","九":"CỬU","十":"THẬP",
    "百":"BÁCH","千":"THIÊN","万":"VẠN","円":"VIÊN","年":"NIÊN","月":"NGUYỆT","日":"NHẬT","時":"THỜI","分":"PHÂN","秒":"MIỂU",
    "週":"CHU","今":"KIM","先":"TIÊN","来":"LAI","毎":"MỖI","半":"BÁN","前":"TIỀN","後":"HẬU","午":"NGỌ","朝":"TRIỀU",
    "昼":"TRÚ","夜":"DẠ","夕":"TỊCH","春":"XUÂN","夏":"HẠ","秋":"THU","冬":"ĐÔNG","曜":"DIỆU","昨":"TẠC","明":"MINH",
    "暗":"ÁM","早":"TẢO","遅":"TRÌ","速":"TỐC","新":"TÂN","古":"CỔ","若":"NHƯỢC","長":"TRƯỜNG","短":"ĐOẢN","高":"CAO",
    "低":"ĐÊ","安":"AN","多":"ĐA","少":"THIỂU","大":"ĐẠI","小":"TIỂU","中":"TRUNG","上":"THƯỢNG","下":"HẠ","左":"TẢ",
    "右":"HỮU","外":"NGOẠI","内":"NỘI","東":"ĐÔNG","西":"TÂY","南":"NAM","北":"BẮC","方":"PHƯƠNG","間":"GIAN","近":"CẬN",
    "遠":"VIỄN","人":"NHÂN","男":"NAM","女":"NỮ","子":"TỬ","親":"THÂN","友":"HỮU","父":"PHỤ","母":"MẪU","兄":"HUYNH",
    "弟":"ĐỆ","姉":"TỶ","妹":"MUỘI","家":"GIA","族":"TỘC","私":"TƯ","自":"TỰ","他":"THA","皆":"GIAI","名":"DANH",
    "氏":"THỊ","様":"DẠNG","者":"GIẢ","員":"VIÊN","客":"KHÁCH","主":"CHỦ","長":"TRƯỞNG","師":"SƯ","生":"SINH","徒":"ĐỒ",

    // Verbs / Actions / Learning
    "学":"HỌC","習":"TẬP","教":"GIÁO","育":"DỤC","勉":"MIỄN","強":"CƯỜNG","読":"ĐỘC","書":"THƯ","見":"KIẾN","聞":"VĂN",
    "話":"THOẠI","言":"NGÔN","語":"NGỮ","思":"TƯ","考":"KHẢO","知":"TRI","理":"LÝ","解":"GIẢI","覚":"GIÁC","忘":"VONG",
    "記":"KÝ","憶":"ỨC","問":"VẤN","題":"ĐỀ","答":"ĐÁP","質":"CHẤT","調":"ĐIỀU","査":"TRA","検":"KIỂM","証":"CHỨNG",
    "研":"NGHIÊN","究":"CỨU","試":"THÍ","験":"NGHIỆM","受":"THỤ","合":"HỢP","格":"CÁCH","落":"LẠC","進":"TIẾN","歩":"BỘ",
    "行":"HÀNH","来":"LAI","帰":"QUY","出":"XUẤT","入":"NHẬP","開":"KHAI","閉":"BẾ","始":"THỦY","終":"CHUNG","続":"TỤC",
    "止":"CHỈ","動":"ĐỘNG","働":"ĐỘNG","作":"TÁC","造":"TẠO","変":"BIẾN","化":"HÓA","更":"CANH","改":"CẢI","善":"THIỆN",
    "修":"TU","正":"CHÍNH","直":"TRỰC","治":"TRỊ","助":"TRỢ","手":"THỦ","伝":"TRUYỀN","達":"ĐẠT","送":"TỐNG","届":"GIỚI",
    "決":"QUYẾT","定":"ĐỊNH","選":"TUYỂN","択":"TRẠCH","使":"SỬ","用":"DỤNG","利":"LỢI","活":"HOẠT","持":"TRÌ","取":"THỦ",
    "置":"TRÍ","放":"PHÓNG","切":"THIẾT","接":"TIẾP","着":"TRƯỚC","脱":"THOÁT","食":"THỰC","飲":"ẨM","買":"MÃI","売":"MẠI",
    "借":"TÁ","貸":"THẢI","返":"PHẢN","払":"PHẤT","給":"CẤP","料":"LIỆU","費":"PHÍ","待":"ĐÃI","会":"HỘI","遇":"NGỘ",
    "起":"KHỞI","寝":"TẨM","立":"LẬP","座":"TỌA","走":"TẨU","歩":"BỘ","乗":"THỪA","降":"GIÁNG","運":"VẬN","転":"CHUYỂN",
    "注":"CHÚ","意":"Ý","頼":"LẠI","願":"NGUYỆN","望":"VỌNG","希":"HY","守":"THỦ","破":"PHÁ","失":"THẤT","敗":"BẠI",
    "成":"THÀNH","功":"CÔNG","勝":"THẮNG","負":"PHỤ","危":"NGUY","険":"HIỂM","難":"NAN","易":"DỊ","簡":"GIẢN","単":"ĐƠN",
    "複":"PHỨC","雑":"TẠP","重":"TRỌNG","軽":"KHINH","深":"THÂM","浅":"THIỂN","広":"QUẢNG","狭":"HIỆP","厚":"HẬU","薄":"BẠC",
    "全":"TOÀN","部":"BỘ","完":"HOÀN","了":"LIỄU","未":"VỊ","済":"TẾ","減":"GIẢM","増":"TĂNG","加":"GIA","足":"TÚC",

    // IT / Business / Engineering / Office
    "要":"YÊU","件":"KIỆN","設":"THIẾT","計":"KẾ","仕":"SĨ","発":"PHÁT","展":"TRIỂN","開":"KHAI","製":"CHẾ","品":"PHẨM",
    "義":"NGHĨA","技":"KỸ","術":"THUẬT","範":"PHẠM","適":"THÍCH","標":"TIÊU","履":"LÝ","歴":"LỊCH","訳":"DỊCH","翻":"PHIÊN","識":"THỨC","創":"SÁNG","途":"ĐỒ","裕":"DỤ","養":"DƯỠNG","素":"TỐ","資":"TƯ","源":"NGUYÊN","環":"HOÀN","境":"CẢNH","索":"TÁC","態":"THÁI",
    "機":"CƠ","能":"NĂNG","性":"TÍNH","効":"HIỆU","果":"QUẢ","率":"SUẤT","質":"CHẤT","量":"LƯỢNG","度":"ĐỘ","値":"TRỊ",
    "数":"SỐ","字":"TỰ","文":"VĂN","章":"CHƯƠNG","句":"CÚ","節":"TIẾT","項":"HẠNG","目":"MỤC","表":"BIỂU","図":"ĐỒ",
    "画":"HỌA","像":"TƯỢNG","面":"DIỆN","情":"TÌNH","報":"BÁO","告":"CÁO","連":"LIÊN","絡":"LẠC","相":"TƯƠNG","談":"ĐÀM",
    "議":"NGHỊ","論":"LUẬN","案":"ÁN","企":"XÍ","業":"NGHIỆP","社":"XÃ","会":"HỘI","部":"BỘ","課":"KHÓA","係":"HỆ",
    "職":"CHỨC","務":"VỤ","勤":"CẦN","労":"LAO","担":"ĐẢM","当":"ĐƯƠNG","責":"TRÁCH","任":"NHIỆM","権":"QUYỀN","限":"HẠN",
    "管":"QUẢN","運":"VẬN","営":"DOANH","経":"KINH","済":"TẾ","財":"TÀI","金":"KIM","額":"NGẠCH","算":"TOÁN","予":"DỰ",
    "実":"THỰC","施":"THI","行":"HÀNH","績":"TÍCH","価":"GIÁ","格":"CÁCH","規":"QUY","模":"MÔ","則":"TẮC","準":"CHUẨN",
    "法":"PHÁP","律":"LUẬT","契":"KHẾ","約":"ƯỚC","条":"ĐIỀU","保":"BẢO","密":"MẬT","秘":"BÍ","防":"PHÒNG","護":"HỘ",
    "障":"CHƯỚNG","害":"HẠI","故":"CỐ","事":"SỰ","件":"KIỆN","異":"DỊ","常":"THƯỜNG","誤":"NGỘ","差":"SAI","欠":"KHUYẾT",
    "陥":"HÃM","復":"PHỤC","旧":"CỰU","備":"BỊ","置":"TRÍ","換":"HOÁN","更":"CANH","新":"TÂN","版":"BẢN","本":"BẢN",
    "録":"LỤC","登":"ĐĂNG","削":"TƯỚC","除":"TRỪ","追":"TRUY","編":"BIÊN","集":"TẬP","削":"TƯỚC","印":"ẤN","刷":"LOÁT",
    "配":"PHỐI","布":"BỐ","納":"NẠP","期":"KỲ","限":"HẠN","締":"ĐẾ","延":"DIÊN","短":"ĐOẢN","縮":"SÚC","程":"TRÌNH",
    "進":"TIẾN","捗":"TRẮC","状":"TRẠNG","況":"HUỐNG","態":"THÁI","環":"HOÀN","境":"CẢNH","構":"CẤU","造":"TẠO","成":"THÀNH",
    "関":"QUAN","係":"HỆ","対":"ĐỐI","応":"ỨNG","象":"TƯỢNG","比":"TỶ","較":"GIÁO","評":"BÌNH","判":"PHÁN","断":"ĐOẠN",
    "確":"XÁC","認":"NHẬN","承":"THỪA","許":"HỨA","可":"KHẢ","否":"PHỦ","禁":"CẤM","要":"YÊU","求":"CẦU","需":"NHU",
    "供":"CUNG","提":"ĐỀ","出":"XUẤT","示":"THỊ","指":"CHỈ","導":"ĐẠO","引":"DẪN","参":"THAM","照":"CHIẾU","拠":"CỨ",
    "電":"ĐIỆN","気":"KHÍ","子":"TỬ","算":"TOÁN","機":"CƠ","網":"VÕNG","線":"TUYẾN","路":"LỘ","回":"HỒI","通":"THÔNG",
    "信":"TÍN","送":"TỐNG","受":"THỤ","処":"XỬ","理":"LÝ","格":"CÁCH","納":"NẠP","蓄":"SÚC","積":"TÍCH","圧":"ÁP",
    "解":"GIẢI","析":"TÍCH","統":"THỐNG","計":"KẾ","推":"SUY","移":"DI","傾":"KHUYNH","向":"HƯỚNG","原":"NGUYÊN","因":"NHÂN",
    "結":"KẾT","果":"QUẢ","影":"ẢNH","響":"HƯỞNG","対":"ĐỐI","策":"SÁCH","防":"PHÒNG","止":"CHỈ","再":"TÁI","発":"PHÁT",
    "頻":"TẦN","繁":"PHỒN","急":"CẤP","緊":"KHẨN","重":"TRỌNG","要":"YÊU","必":"TẤT","須":"TU","優":"ƯU","先":"TIÊN",
    "順":"THUẬN","序":"TỰ","段":"ĐOẠN","階":"GIAI","層":"TẦNG","域":"VỰC","界":"GIỚI","囲":"VI","枠":"HOẠCH","軸":"TRỤC",
    "拠":"CỨ","点":"ĐIỂM","端":"ĐOAN","末":"MẠT","頭":"ĐẦU","尾":"VĨ","側":"TRẮC","角":"GIÁC","辺":"BIÊN","芯":"TÂM",

    // Places / Nature / Society / Life
    "国":"QUỐC","県":"HUYỆN","都":"ĐÔ","府":"PHỦ","市":"THỊ","区":"KHU","町":"ĐINH","村":"THÔN","駅":"DỊCH","港":"CẢNG",
    "空":"KHÔNG","海":"HẢI","山":"SƠN","川":"XUYÊN","森":"SÂM","林":"LÂM","木":"MỘC","花":"HOA","草":"THẢO","雨":"VŨ",
    "雪":"TUYẾT","風":"PHONG","雲":"VÂN","天":"THIÊN","地":"ĐỊA","火":"HỎA","水":"THỦY","土":"THỔ","光":"QUANG","音":"ÂM",
    "声":"THANH","色":"SẮC","白":"BẠCH","黒":"HẮC","赤":"XÍCH","青":"THANH","黄":"HOÀNG","緑":"LỤC","茶":"TRÀ","銀":"NGÂN",
    "病":"BỆNH","院":"VIỆN","医":"Y","薬":"DƯỢC","健":"KIỆN","康":"KHANG","心":"TÂM","体":"THỂ","頭":"ĐẦU","目":"MỤC",
    "耳":"NHĨ","口":"KHẨU","鼻":"TỴ","足":"TÚC","首":"THỦ","肩":"KIÊN","胸":"HUNG","腹":"PHÚC","背":"BỐI","血":"HUYẾT",
    "交":"GIAO","車":"XA","道":"ĐẠO","橋":"KIỀU","船":"THUYỀN","飛":"PHI","旅":"LỮ","館":"QUÁN","店":"ĐIẾM","場":"TRƯỜNG",
    "所":"SỞ","室":"THẤT","階":"GIAI","校":"HIỆU","園":"VIÊN","寺":"TỰ","神":"THẦN","祭":"TẾ","礼":"LỄ","儀":"NGHI",
    "文":"VĂN","史":"SỬ","世":"THẾ","界":"GIỚI","民":"DÂN","政":"CHÍNH","治":"TRỊ","軍":"QUÂN","戦":"CHIẾN","平":"BÌNH",
    "和":"HÒA","幸":"HẠNH","福":"PHÚC","楽":"LẠC","喜":"HỶ","悲":"BI","怒":"NỘ","苦":"KHỔ","愛":"ÁI","好":"HẢO",
    "嫌":"HIỀM","美":"MỸ","悪":"ÁC","優":"ƯU","強":"CƯỜNG","弱":"NHƯỢC","忙":"MANG","暇":"HẠ","静":"TĨNH","賑":"CHẤN",
    "温":"ÔN","冷":"LÃNH","暑":"THỬ","寒":"HÀN","暖":"NOÃN","涼":"LƯƠNG","熱":"NHIỆT","乾":"CAN","湿":"THẤP","清":"THANH",
    "汚":"Ô","明":"MINH","確":"XÁC","疑":"NGHI","感":"CẢM","想":"TƯỞNG","情":"TÌNH","念":"NIỆM","覚":"GIÁC","趣":"THÚ",
    "味":"VỊ","香":"HƯƠNG","匂":"CHÂU","形":"HÌNH","勢":"THẾ","力":"LỰC","特":"ĐẶC","別":"BIỆT","普":"PHỔ","般":"BAN",
    "個":"CÁ","共":"CỘNG","同":"ĐỒNG","等":"ĐẲNG","均":"QUÂN","平":"BÌNH","整":"CHỈNH","乱":"LOẠN","混":"HỖN","合":"HỢP",
    "離":"LY","別":"BIỆT","集":"TẬP","散":"TÁN","包":"BAO","含":"HÀM","除":"TRỪ","属":"THUỘC","類":"LOẠI","種":"CHỦNG",
    "型":"HÌNH","式":"THỨC","系":"HỆ","統":"THỐNG","列":"LIỆT","並":"TỊNH","順":"THUẬN","逆":"NGHỊCH","対":"ĐỐI","称":"XƯNG",
    "約":"ƯỚC","略":"LƯỢC","詳":"TƯỜNG","細":"TẾ","概":"KHÁI","念":"NIỆM","説":"THUYẾT","明":"MINH","例":"LỆ","証":"CHỨNG",
    "拠":"CỨ","基":"CƠ","礎":"SỞ","本":"BẢN","末":"MẠT","主":"CHỦ","副":"PHÓ","正":"CHÍNH","仮":"GIẢ","真":"CHÂN",
    "偽":"NGỤY","現":"HIỆN","在":"TẠI","過":"QUÁ","去":"KHỨ","将":"TƯƠNG","来":"LAI","永":"VĨNH","久":"CỬU","瞬":"THUẤN",
    "節":"TIẾT","省":"TỈNH","浪":"LẠNG","費":"PHÍ","貯":"TRỮ","蔵":"TÀNG","借":"TÁ","償":"THƯỜNG","損":"TỔN","益":"ÍCH",
    "収":"THU","支":"CHI","税":"THUẾ","株":"CHU","券":"KHOÁN","銀":"NGÂN","行":"HÀNH","貨":"HÓA","幣":"TỆ","貿":"MẬU",
    "貿":"MẬU","易":"DỊCH","輸":"THÂU","販":"PHÁN","売":"MẠI","顧":"CỐ","客":"KHÁCH","接":"TIẾP","待":"ĐÃI","満":"MÃN",
    "足":"TÚC","不":"BẤT","無":"VÔ","非":"PHI","未":"VỊ","消":"TIÊU","減":"GIẢM","増":"TĂNG","膨":"BÀNH","縮":"SÚC",
    "複":"PHỨC","写":"TẢ","載":"TẢI","存":"TỒN","保":"BẢO","維":"DUY","持":"TRÌ","修":"TU","復":"PHỤC","退":"THOÁI",
    "引":"DẪN","継":"KẾ","続":"TỤC","切":"THIẾT","替":"THẾ","補":"BỔ","充":"SUNG","埋":"MAI","掘":"QUẬT","築":"TRÚC",
    "建":"KIẾN","壊":"HOẠI","倒":"ĐẢO","立":"LẬP","拡":"KHUẾCH","狭":"HIỆP","伸":"THÂN","縮":"SÚC","曲":"KHÚC","折":"CHIẾT",
    "繋":"HỆ","結":"KẾT","解":"GIẢI","締":"ĐẾ","緩":"HOÃN","固":"CỐ","柔":"NHU","硬":"NGẠC","滑":"HOẠT","粗":"THÔ",
    "鋭":"DUỆ","鈍":"ĐỘN","速":"TỐC","遅":"TRÌ","敏":"MẪN","捷":"TIỆP","緩":"HOÃN","急":"CẤP","静":"TĨNH","騒":"TAO",
    "響":"HƯỞNG","鳴":"MINH","叫":"KHIẾU","笑":"TIẾU","泣":"KHẤP","涙":"LỆ","汗":"HÃN","息":"TỨC","眠":"MIÊN","夢":"MỘNG",
    "壁":"BÍCH","窓":"SONG","戸":"HỘ","門":"MÔN","庭":"ĐÌNH","屋":"ỐC","根":"CĂN","柱":"TRỤ","床":"SÀNG","階":"GIAI",
    "道":"ĐẠO","街":"NHAI","角":"GIÁC","隅":"NGUNG","奥":"ÁO","表":"BIỂU","裏":"LÝ","表":"BIỂU","側":"TRẮC","周":"CHU",
    "近":"CẬN","隣":"LÂN","向":"HƯỚNG","越":"VIỆT","渡":"ĐỘ","過":"QUÁ","届":"GIỚI","至":"CHÍ","達":"ĐẠT","及":"CẬP",
    "残":"TÀN","余":"DƯ","欠":"KHUYẾT","挑":"KHIÊU","戦":"CHIẾN","競":"CẠNH","争":"TRANH","協":"HIỆP",
    "賛":"TÁN","反":"PHẢN","許":"HỨA","拒":"CỰ","絶":"TUYỆT","断":"ĐOẠN","受":"THỤ","与":"DỮ","授":"THỤ","奪":"ĐOẠT",
    "得":"ĐẮC","獲":"HOẠCH","探":"THÁM","捜":"SƯU","索":"TÁC","発":"PHÁT","見":"KIẾN","隠":"ẨN","示":"THỊ","現":"HIỆN",
    "露":"LỘ","表":"BIỂU","現":"HIỆN","描":"MIÊU","塗":"ĐỒ","飾":"SỨC","洗":"TẨY","掃":"TẢO","除":"TRỪ","整":"CHỈNH",
    "備":"BỊ","設":"THIẾT","準":"CHUẨN","片":"PHIẾN","付":"PHÓ","寄":"KÝ","戻":"LỆ","移":"DI","動":"ĐỘNG","揺":"DAO",
    "震":"CHẤN","転":"CHUYỂN","落":"LẠC","浮":"PHÙ","沈":"TRẦM","飛":"PHI","跳":"KHIÊU","昇":"THĂNG","降":"GIÁNG","登":"ĐĂNG",
    "抜":"BẠT","差":"SAI","込":"NHẬP","突":"ĐỘT","打":"ĐẢ","叩":"KHẤU","押":"ÁP","引":"DẪN","振":"CHẤN","投":"ĐẦU",
    "拾":"THẬP","抱":"BÃO","背":"BỐI","運":"VẬN","送":"TỐNG","迎":"NGHÊNH","招":"CHIÊU","訪":"PHỎNG","問":"VẤN","尋":"TẦM"
  };

  function isKanjiChar(ch) {
    const code = ch.codePointAt(0);
    return code >= 0x4e00 && code <= 0x9faf;
  }

  function hasKanji(text) {
    return /[\u4e00-\u9faf]/.test(String(text || ""));
  }

  function lookupHanViet(japanese) {
    const src = String(japanese || "").trim();
    if (!src || !hasKanji(src)) return "";
    const parts = [];
    for (const ch of src) {
      if (!isKanjiChar(ch)) continue;
      if (KANJI_HAN_VIET[ch]) {
        parts.push(KANJI_HAN_VIET[ch]);
      }
    }
    return parts.join(" ");
  }

  function normalizeToHiragana(raw) {
    return String(raw || "")
      .trim()
      .replace(/[\u3000\s]+/g, "")
      .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
      .replace(/ー/g, "ー")
      .toLowerCase();
  }

  function normalizeLoose(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[\u3000\s.,!?;:。、！？「」『』（）()]+/g, " ")
      .trim();
  }

  function buildCharDiffHtml(expected, actual) {
    const exp = [...String(expected || "")];
    const act = [...String(actual || "")];
    const maxLen = Math.max(exp.length, act.length);
    const out = [];
    for (let i = 0; i < maxLen; i++) {
      const e = exp[i] ?? "";
      const a = act[i] ?? "";
      if (e && a && normalizeToHiragana(e) === normalizeToHiragana(a)) {
        out.push(`<span class="char-diff-ok">${escapeHtml(a)}</span>`);
      } else if (a && !e) {
        out.push(`<span class="char-diff-extra">${escapeHtml(a)}</span>`);
      } else if (!a && e) {
        out.push(`<span class="char-diff-miss">${escapeHtml(e)}</span>`);
      } else {
        out.push(`<span class="char-diff-err" title="Đúng: ${escapeHtml(e)}">${escapeHtml(a)}</span>`);
      }
    }
    return out.join("");
  }

  function speakWithRate(text, rate = 1.0) {
    const value = String(text || "").trim();
    if (!value || !("speechSynthesis" in window)) {
      if (typeof toast === "function") toast("Trình duyệt chưa hỗ trợ phát âm tự động.", "info");
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(value);
      utter.lang = "ja-JP";
      utter.rate = Math.max(0.5, Math.min(1.5, Number(rate) || 1.0));
      const voices = window.speechSynthesis.getVoices?.() || [];
      const jaVoice = voices.find((v) => /^ja[-_]/i.test(v.lang));
      if (jaVoice) utter.voice = jaVoice;
      window.speechSynthesis.speak(utter);
    } catch {
      if (typeof speakJapaneseText === "function") speakJapaneseText(value);
    }
  }

  // Exact mirror of VocabularyEntry.applyAnkiReview for live interval badges
  function predictAnkiIntervals(entry) {
    const ease = (!entry || !entry.srsEaseFactor || entry.srsEaseFactor <= 0) ? 2.5 : Number(entry.srsEaseFactor);
    const interval = Math.max(0, Number(entry?.srsIntervalDays) || 0);
    const reps = Math.max(0, Number(entry?.srsReps) || 0);

    const hardDays = reps === 0 ? 1 : Math.max(1, Math.round(Math.max(1, interval) * 1.2));
    const goodReps = reps + 1;
    const goodDays = goodReps === 1 ? 1 : goodReps === 2 ? 6 : Math.max(1, Math.round(Math.max(1, interval) * ease));
    const easyReps = reps + 1;
    const easyDays = easyReps === 1 ? 4 : easyReps === 2 ? 10 : Math.max(2, Math.round(Math.max(1, interval) * ease * 1.3));

    return {
      AGAIN: "1 phút",
      HARD: `${hardDays} ngày`,
      GOOD: `${goodDays} ngày`,
      EASY: `${easyDays} ngày`
    };
  }

  function ankiBucket(entry) {
    if (!entry) return "new";
    const reps = Number(entry.srsReps) || 0;
    const dueRaw = entry.srsDueAt;
    if (!dueRaw) {
      if (reps === 0) return "new";
      return "due";
    }
    const dueTs = Date.parse(dueRaw);
    if (!Number.isFinite(dueTs)) return reps === 0 ? "new" : "due";
    return dueTs <= Date.now() ? "due" : "learned";
  }

  function getHanVietDisplay(entry) {
    if (!entry) return "";
    return (entry.hanViet || lookupHanViet(entry.japanese) || "").trim();
  }

  async function submitAnkiReview(entryId, rating, opts = {}) {
    if (!state.authenticated || !entryId) return null;
    const normalized = String(rating || "GOOD").toUpperCase();
    try {
      const res = await api(`/api/vocabulary/${encodeURIComponent(entryId)}/anki-review`, {
        method: "POST",
        background: Boolean(opts.silent),
        body: JSON.stringify({ rating: normalized })
      });
      const target = state.vocabulary.find((e) => String(e.id) === String(entryId));
      if (target && res.entry) {
        Object.assign(target, res.entry);
      }
      const book = state.vocabularyBooks.find((b) => b.name === res.setName);
      if (book) {
        book.masteredCount = res.masteredCount;
        book.partialCount = res.partialCount;
        book.unlearnedCount = res.unlearnedCount;
        book.masteryPercent = res.masteryPercent;
      }
      if (typeof renderVocabularyBooks === "function") renderVocabularyBooks();
      if (typeof updateSrsMasteryBar === "function") updateSrsMasteryBar();
      window.refreshDashboardStats?.({ triggerCelebration: true });
      if (!opts.silent) {
        const label = normalized === "AGAIN" ? "Lại" : normalized === "HARD" ? "Khó" : normalized === "EASY" ? "Dễ" : "Tốt";
        toast(`Anki · ${label}: hẹn ôn lại sau ${res.nextIntervalLabel}`, "info", 2100);
      }
      return res;
    } catch (error) {
      if (!opts.silent) toast(error.message || "Không lưu được lịch ôn Anki.", "error");
      return null;
    }
  }

  async function toggleVocabStar(entryId) {
    if (!state.authenticated || !entryId) return;
    const entry = state.vocabulary.find((e) => String(e.id) === String(entryId));
    if (!entry) return;
    const nextVal = !entry.starred;
    entry.starred = nextVal;
    refreshAllVocabViews();
    try {
      const res = await api(`/api/vocabulary/${encodeURIComponent(entryId)}/star`, {
        method: "POST",
        body: JSON.stringify({ starred: nextVal })
      });
      entry.starred = Boolean(res.starred);
      refreshAllVocabViews();
      toast(entry.starred ? "Đã thêm vào ★ Từ khó" : "Đã bỏ dấu ★ Từ khó", "info", 1600);
    } catch (error) {
      entry.starred = !nextVal;
      refreshAllVocabViews();
      toast(error.message || "Không cập nhật được dấu sao.", "error");
    }
  }

  async function editVocabHanViet(entryId) {
    if (!state.authenticated || !entryId) return;
    const entry = state.vocabulary.find((e) => String(e.id) === String(entryId));
    if (!entry) return;
    const current = (entry.hanViet || lookupHanViet(entry.japanese) || "").trim();
    const next = window.prompt(`Nhập âm / nghĩa Hán Việt cho từ “${entry.japanese}”:`, current);
    if (next === null) return;
    const trimmed = next.trim();
    await withButtonLoading($("[data-fc-edit-hanviet]"), "", async () => {
      try {
        const res = await api(`/api/vocabulary/${encodeURIComponent(entryId)}/han-viet`, {
          method: "POST",
          body: JSON.stringify({ hanViet: trimmed })
        });
        entry.hanViet = res.hanViet || null;
        refreshAllVocabViews();
        toast(trimmed ? `Đã lưu Hán Việt: ${trimmed}` : "Đã xóa Hán Việt tùy chỉnh (dùng gợi ý tự động).", "success", 2000);
      } catch (error) {
        toast(error.message || "Không lưu được Hán Việt.", "error");
      }
    });
  }

  function refreshAllVocabViews() {
    if (typeof renderVocabulary === "function") renderVocabulary();
    if (typeof renderFlashcard === "function") renderFlashcard();
    if (state.vocabTab === "study") renderStudio();
  }

  /* =================================================================
     STUDIO STATE
     ================================================================= */
  const studio = {
    mode: "learn", // learn | dictation | kanji-hira | test
    learnModeType: "mixed", // mixed (MCQ + Write) | mcq-only
    scope: "all",  // all | starred | due
    rate: 1.0,
    // Learn mode
    learnQueue: [], // [{ entry, stage: 'mcq' | 'write', mastered: false }]
    learnActive: null,
    learnAnswered: false,
    learnLastCorrect: false,
    learnOptions: [],
    learnCorrect: 0,
    learnWrong: 0,
    learnKey: "",
    // Dictation mode
    dictList: [],
    dictIndex: 0,
    dictAnswered: false,
    dictLastCorrect: false,
    dictCorrect: 0,
    dictKey: "",
    // Kanji -> Hiragana mode
    khList: [],
    khIndex: 0,
    khAnswered: false,
    khLastCorrect: false,
    khShowHint: false,
    khStreak: 0,
    khCorrect: 0,
    khOnlyKanjiFallback: false,
    khKey: "",
    // Test mode
    testConfig: {
      count: 10,
      types: { mcq: true, tf: true, dictation: true, kh: true, write: true }
    },
    testQuestions: [],
    testAnswers: {},
    testSubmitted: false,
    testScore: 0
  };

  function getStudioBaseEntries() {
    if (state.studyBook) {
      return state.vocabulary.filter((e) => (e.setName || "Từ vựng của tôi") === state.studyBook);
    }
    return state.vocabulary;
  }

  function getStudioEntries() {
    const base = getStudioBaseEntries();
    if (studio.scope === "starred") return base.filter((e) => Boolean(e.starred));
    if (studio.scope === "due") return base.filter((e) => ankiBucket(e) === "due");
    return base;
  }

  function studioKey() {
    return `${state.studyBook || "__ALL__"}:${studio.scope}:${getStudioEntries().length}`;
  }

  function renderStudio() {
    const panel = $("#study-studio-panel");
    if (!panel) return;

    const books = state.vocabularyBooks || [];
    const baseEntries = getStudioBaseEntries();
    const scopedEntries = getStudioEntries();

    let ankiNew = 0;
    let ankiDue = 0;
    let ankiLearned = 0;
    let starCount = 0;
    baseEntries.forEach((e) => {
      if (e.starred) starCount++;
      const b = ankiBucket(e);
      if (b === "due") ankiDue++;
      else if (b === "learned") ankiLearned++;
      else ankiNew++;
    });

    const bookOpts = [
      `<option value="">Tất cả sổ từ (${state.vocabulary.length} từ)</option>`,
      ...books.map((b) => `<option value="${escapeHtml(b.name)}" ${b.name === state.studyBook ? "selected" : ""}>${escapeHtml(b.name)} (${b.entryCount})</option>`)
    ].join("");

    let bodyHtml = "";
    if (!scopedEntries.length) {
      bodyHtml = `
        <div class="studio-empty">
          <span class="studio-empty-icon">${studio.scope === "starred" ? "★" : studio.scope === "due" ? "⏰" : "📚"}</span>
          <h3>${studio.scope === "starred" ? "Chưa có từ khó ★ nào trong phạm vi này" : studio.scope === "due" ? "Tuyệt vời! Bạn không có từ nào đến hạn Anki" : "Hãy chọn sổ từ hoặc thêm từ vựng trước"}</h3>
          <p>${studio.scope !== "all" ? "Chuyển sang phạm vi “Tất cả” để tiếp tục học ngay." : "Vào tab Sổ từ để thêm từ thủ công, tải file hoặc dùng AI."}</p>
          ${studio.scope !== "all" ? `<button type="button" class="button button-primary" data-studio-scope="all">Xem tất cả từ (${baseEntries.length})</button>` : ""}
        </div>`;
    } else if (studio.mode === "learn") {
      bodyHtml = renderLearnMode(scopedEntries, baseEntries);
    } else if (studio.mode === "dictation") {
      bodyHtml = renderDictationMode(scopedEntries);
    } else if (studio.mode === "kanji-hira") {
      bodyHtml = renderKanjiHiraMode(scopedEntries);
    } else if (studio.mode === "test") {
      bodyHtml = renderTestMode(scopedEntries, baseEntries);
    }

    panel.innerHTML = `
      <div class="studio-shell">
        <div class="studio-topbar">
          <button type="button" class="flashcard-exit" data-vocab-back>← Quay lại sổ từ</button>
          <div class="studio-anki-summary" aria-label="Thống kê Anki SM-2">
            <span class="anki-pill is-new">Mới: <b>${ankiNew}</b></span>
            <span class="anki-pill is-due">Đến hạn: <b>${ankiDue}</b></span>
            <span class="anki-pill is-learned">Đã thuộc: <b>${ankiLearned}</b></span>
          </div>
        </div>

        <div class="studio-header">
          <div>
            <p class="eyebrow">QUIZLET PLUS × ANKI SM-2</p>
            <h2>Trung tâm học &amp; luyện thi từ vựng</h2>
            <p class="studio-sub">Học thích ứng, nghe chép chính tả, gõ Kanji → Hiragana và tạo đề kiểm tra tự chấm điểm.</p>
          </div>
          <div class="studio-controls">
            <label class="study-book-select" style="margin:0">Bộ từ ôn tập
              <select id="studio-book-select" class="deck-filter">${bookOpts}</select>
            </label>
          </div>
        </div>

        <div class="studio-scope-row" role="group" aria-label="Phạm vi từ vựng">
          <button type="button" class="fc-filter-chip ${studio.scope === "all" ? "is-active" : ""}" data-studio-scope="all">Tất cả (${baseEntries.length})</button>
          <button type="button" class="fc-filter-chip ${studio.scope === "starred" ? "is-active" : ""}" data-studio-scope="starred">★ Từ khó (${starCount})</button>
          <button type="button" class="fc-filter-chip ${studio.scope === "due" ? "is-active" : ""}" data-studio-scope="due">⏰ Đến hạn Anki (${ankiDue})</button>
        </div>

        <div class="studio-mode-grid" role="tablist" aria-label="Chế độ học Quizlet Plus và Anki">
          <button type="button" class="studio-mode-card ${studio.mode === "learn" ? "is-active" : ""}" data-studio-mode="learn" role="tab" aria-selected="${studio.mode === "learn"}">
            <span class="studio-mode-icon">🎯</span>
            <div><strong>Học thích ứng (Learn)</strong><small>Trắc nghiệm → Tự gõ nghĩa</small></div>
          </button>
          <button type="button" class="studio-mode-card ${studio.mode === "dictation" ? "is-active" : ""}" data-studio-mode="dictation" role="tab" aria-selected="${studio.mode === "dictation"}">
            <span class="studio-mode-icon">🎧</span>
            <div><strong>Nghe chép chính tả</strong><small>Nghe Nhật · Chấm từng ký tự</small></div>
          </button>
          <button type="button" class="studio-mode-card ${studio.mode === "kanji-hira" ? "is-active" : ""}" data-studio-mode="kanji-hira" role="tab" aria-selected="${studio.mode === "kanji-hira"}">
            <span class="studio-mode-icon">漢→あ</span>
            <div><strong>Kanji → Hiragana</strong><small>Luyện gõ cách đọc chuẩn</small></div>
          </button>
          <button type="button" class="studio-mode-card ${studio.mode === "test" ? "is-active" : ""}" data-studio-mode="test" role="tab" aria-selected="${studio.mode === "test"}">
            <span class="studio-mode-icon">📝</span>
            <div><strong>Kiểm tra (Test)</strong><small>Đề trộn đa dạng · Chấm ngay</small></div>
          </button>
        </div>

        <div class="studio-stage">${bodyHtml}</div>
      </div>`;
  }

  /* ---------------- MODE 1: QUIZLET PLUS ADAPTIVE LEARN ---------------- */
  function initLearnQueue(entries) {
    studio.learnKey = studioKey();
    studio.learnQueue = shuffled(entries).map((e) => ({ entry: e, stage: "mcq", mastered: false }));
    studio.learnCorrect = 0;
    studio.learnWrong = 0;
    studio.learnAnswered = false;
    studio.learnLastCorrect = false;
    pickNextLearnItem(entries);
  }

  function finishStudioActivity({ gameMode, title, correctCount, totalCount, onRestart }) {
    if (typeof recordGameSessionBonus === "function" && totalCount >= 1) {
      recordGameSessionBonus({
        gameMode,
        correctCount: Math.min(correctCount, totalCount),
        totalCount
      }).then((res) => {
        window.refreshDashboardStats?.({ triggerCelebration: true });
        if (typeof window.showQuizCompletionCelebration === "function") {
          window.showQuizCompletionCelebration({
            eyebrow: "HOÀN THÀNH PHIÊN LUYỆN TẬP",
            title,
            correctCount,
            totalCount,
            xpEarned: correctCount * 12 + (Number(res?.awardedPoints) || 0),
            pointsEarned: Number(res?.awardedPoints) || 0,
            primaryLabel: "↻ Luyện tiếp vòng mới",
            onPrimary: onRestart,
            secondaryLabel: "Xem tổng kết"
          });
        }
      });
    } else if (typeof window.showQuizCompletionCelebration === "function") {
      window.showQuizCompletionCelebration({
        eyebrow: "HOÀN THÀNH PHIÊN LUYỆN TẬP",
        title,
        correctCount,
        totalCount,
        primaryLabel: "↻ Luyện tiếp vòng mới",
        onPrimary: onRestart,
        secondaryLabel: "Xem tổng kết"
      });
    }
  }

  function pickNextLearnItem(pool) {
    const next = studio.learnQueue.find((it) => !it.mastered);
    studio.learnActive = next || null;
    studio.learnAnswered = false;
    studio.learnLastCorrect = false;
    if (next && next.stage === "mcq") {
      const distractors = shuffled(pool.filter((x) => x.id !== next.entry.id)).slice(0, 3);
      studio.learnOptions = shuffled([next.entry, ...distractors]);
    } else {
      studio.learnOptions = [];
    }
  }

  function renderLearnMode(entries, allPool) {
    if (studio.learnKey !== studioKey() || !studio.learnQueue.length) {
      initLearnQueue(entries);
    }
    const total = studio.learnQueue.length;
    const masteredCount = studio.learnQueue.filter((it) => it.mastered).length;
    const writeCount = studio.learnQueue.filter((it) => !it.mastered && it.stage === "write").length;
    const pct = total ? Math.round(((masteredCount + writeCount * 0.5) / total) * 100) : 0;

    const modeSwitchHtml = `
      <div class="studio-learn-mode-switch" role="group" aria-label="Chế độ Học thích ứng">
        <span class="learn-switch-label">Chế độ câu hỏi:</span>
        <button type="button" class="learn-mode-pill ${studio.learnModeType === "mixed" ? "is-active" : ""}" data-learn-type="mixed">✍ Trắc nghiệm + Tự gõ nghĩa</button>
        <button type="button" class="learn-mode-pill ${studio.learnModeType === "mcq-only" ? "is-active" : ""}" data-learn-type="mcq-only">☑ Chỉ trắc nghiệm</button>
      </div>`;

    if (!studio.learnActive) {
      return `
        <div class="studio-complete-card">
          ${modeSwitchHtml}
          <p class="eyebrow">HOÀN THÀNH PHIÊN HỌC THÍCH ỨNG 🎉</p>
          <h3>Bạn đã nắm chắc toàn bộ ${total} từ!</h3>
          <div class="fc-summary-stats">
            <div class="fc-sum-stat is-mastered"><strong>${masteredCount}</strong><span>Thuộc sâu</span></div>
            <div class="fc-sum-stat is-partial"><strong>${studio.learnCorrect}</strong><span>Lượt đúng</span></div>
            <div class="fc-sum-stat is-unlearned"><strong>${studio.learnWrong}</strong><span>Lượt sai</span></div>
          </div>
          <button type="button" class="button button-primary" data-learn-restart>↺ Học lại vòng mới</button>
        </div>`;
    }

    const item = studio.learnActive;
    const e = item.entry;
    const hv = getHanVietDisplay(e);
    const isMcq = studio.learnModeType === "mcq-only" || item.stage === "mcq";
    const stageBadge = studio.learnModeType === "mcq-only"
      ? "Chế độ Chỉ trắc nghiệm · Chọn đáp án đúng"
      : (isMcq ? "Bước 1/2 · Nhận diện (Trắc nghiệm)" : "Bước 2/2 · Chủ động nhớ (Tự gõ nghĩa)");

    let interactionHtml = "";
    if (isMcq) {
      const pool = allPool.length >= 2 ? allPool : entries;
      if (!studio.learnOptions.length) {
        const distractors = shuffled(pool.filter((x) => x.id !== e.id)).slice(0, 3);
        studio.learnOptions = shuffled([e, ...distractors]);
      }
      interactionHtml = `
        <div class="studio-mcq-grid">
          ${studio.learnOptions.map((opt, idx) => {
            const isTarget = String(opt.id) === String(e.id);
            const cls = studio.learnAnswered
              ? (isTarget ? "is-correct" : "is-dim")
              : "";
            return `<button type="button" class="studio-mcq-btn ${cls}" data-learn-mcq="${opt.id}" ${studio.learnAnswered ? "disabled" : ""}>
              <span class="mcq-num">${idx + 1}</span>
              <span>${escapeHtml(opt.vietnamese || opt.reading || opt.japanese)}</span>
            </button>`;
          }).join("")}
        </div>`;
    } else {
      interactionHtml = `
        <form class="studio-input-form" id="studio-learn-write-form">
          <input type="text" id="studio-learn-input" autocomplete="off" placeholder="Gõ nghĩa tiếng Việt hoặc cách đọc Hiragana..." ${studio.learnAnswered ? "disabled" : ""}>
          <button type="submit" class="button button-primary" ${studio.learnAnswered ? "disabled" : ""}>Kiểm tra</button>
        </form>`;
    }

    const feedbackHtml = studio.learnAnswered ? `
      <div class="studio-feedback ${studio.learnLastCorrect ? "is-ok" : "is-err"}">
        <div class="studio-feedback-head">
          <strong>${studio.learnLastCorrect ? (studio.learnModeType === "mcq-only" ? "✓ Chính xác! Đã thuộc từ này" : (isMcq ? "✓ Chính xác! Lên bước gõ tự nhớ" : "✓ Xuất sắc! Đã ghi nhớ sâu từ này")) : "✕ Chưa đúng — từ này sẽ quay lại sau 2 lượt"}</strong>
          <button type="button" class="button button-primary button-small" data-learn-next>Tiếp theo →</button>
        </div>
        <div class="studio-answer-reveal">
          <strong lang="ja">${escapeHtml(e.japanese)}</strong>
          ${e.reading ? `<span lang="ja">(${escapeHtml(e.reading)})</span>` : ""}
          ${hv ? `<span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
          <p>${escapeHtml(e.vietnamese || "Chưa có nghĩa")}</p>
          ${e.example ? `<small lang="ja">${escapeHtml(e.example)}</small>` : ""}
        </div>
      </div>` : "";

    return `
      <div class="studio-card">
        ${modeSwitchHtml}
        <div class="studio-card-meta">
          <span class="studio-stage-pill">${stageBadge}</span>
          <span>${masteredCount} / ${total} từ thuộc sâu (${pct}%)</span>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${pct}%"></div></div>
        <div class="studio-prompt-box">
          <div class="studio-prompt-actions">
            <button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}" title="Đánh dấu từ khó">${e.starred ? "★" : "☆"}</button>
            <button type="button" class="fc-speak-btn" data-studio-speak="${escapeHtml(e.japanese)}" title="Nghe phát âm">🔊</button>
          </div>
          <strong class="studio-big-word" lang="ja">${escapeHtml(e.japanese)}</strong>
          ${isMcq && e.reading ? `<small class="studio-prompt-reading" lang="ja">${escapeHtml(e.reading)}</small>` : ""}
        </div>
        ${interactionHtml}
        ${feedbackHtml}
      </div>`;
  }

  /* ---------------- MODE 2: LISTENING DICTATION ---------------- */
  function initDictation(entries) {
    studio.dictKey = studioKey();
    studio.dictList = shuffled(entries);
    studio.dictIndex = 0;
    studio.dictAnswered = false;
    studio.dictLastCorrect = false;
    studio.dictCorrect = 0;
    studio.dictUserInput = "";
  }

  function renderDictationMode(entries) {
    if (studio.dictKey !== studioKey() || !studio.dictList.length) {
      initDictation(entries);
    }
    if (studio.dictIndex >= studio.dictList.length) {
      const pct = Math.round((studio.dictCorrect / studio.dictList.length) * 100);
      return `
        <div class="studio-complete-card">
          <p class="eyebrow">HOÀN THÀNH NGHE CHÉP CHÍNH TẢ 🎧</p>
          <h3>Bạn nghe đúng ${studio.dictCorrect} / ${studio.dictList.length} từ (${pct}%)</h3>
          <button type="button" class="button button-primary" data-dict-restart>↺ Luyện nghe lại vòng mới</button>
        </div>`;
    }

    const e = studio.dictList[studio.dictIndex];
    const hv = getHanVietDisplay(e);
    const pct = Math.round(((studio.dictIndex + 1) / studio.dictList.length) * 100);

    let feedbackHtml = "";
    if (studio.dictAnswered) {
      const expectedCompare = e.reading || e.japanese;
      const diffHtml = studio.dictLastCorrect ? "" : `<div class="char-diff-box"><span>So sánh ký tự:</span> ${buildCharDiffHtml(expectedCompare, studio.dictUserInput)}</div>`;
      const iv = predictAnkiIntervals(e);
      feedbackHtml = `
        <div class="studio-feedback ${studio.dictLastCorrect ? "is-ok" : "is-err"}">
          <div class="studio-feedback-head">
            <strong>${studio.dictLastCorrect ? "✓ Nghe chuẩn xác!" : "✕ Chưa khớp hoàn toàn — xem diff bên dưới"}</strong>
            <button type="button" class="button button-primary button-small" data-dict-next>Từ tiếp theo →</button>
          </div>
          ${diffHtml}
          <div class="studio-answer-reveal">
            <strong lang="ja">${escapeHtml(e.japanese)}</strong>
            ${e.reading ? `<span lang="ja">(${escapeHtml(e.reading)})</span>` : ""}
            ${hv ? `<span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
            <p>${escapeHtml(e.vietnamese || "")}</p>
            ${e.example ? `<small lang="ja">${escapeHtml(e.example)}</small>` : ""}
          </div>
          <div class="studio-anki-inline">
            <small>Đánh giá Anki:</small>
            <button type="button" class="anki-mini-btn is-again" data-studio-anki="${e.id}" data-rate="AGAIN">Lại (${iv.AGAIN})</button>
            <button type="button" class="anki-mini-btn is-hard" data-studio-anki="${e.id}" data-rate="HARD">Khó (${iv.HARD})</button>
            <button type="button" class="anki-mini-btn is-good" data-studio-anki="${e.id}" data-rate="GOOD">Tốt (${iv.GOOD})</button>
            <button type="button" class="anki-mini-btn is-easy" data-studio-anki="${e.id}" data-rate="EASY">Dễ (${iv.EASY})</button>
          </div>
        </div>`;
    }

    return `
      <div class="studio-card">
        <div class="studio-card-meta">
          <span class="studio-stage-pill">🎧 Nghe chép chính tả</span>
          <span>${studio.dictIndex + 1} / ${studio.dictList.length} · Đúng: ${studio.dictCorrect}</span>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${pct}%"></div></div>
        <div class="studio-dictation-box">
          <div class="studio-prompt-actions">
            <button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}" title="Đánh dấu từ khó">${e.starred ? "★" : "☆"}</button>
          </div>
          <button type="button" class="studio-audio-orb" data-dict-play="${studio.rate}" aria-label="Nghe từ tiếng Nhật">🔊</button>
          <p class="studio-audio-hint">Bấm loa (hoặc phím <kbd>R</kbd>) để nghe · Chậm <kbd>S</kbd> · Nhập chữ <b>Kanji</b> hoặc <b>Hiragana</b></p>
          <div class="studio-speed-row">
            ${[0.75, 1.0, 1.25].map((r) => `<button type="button" class="preset-chip ${studio.rate === r ? "is-active" : ""}" data-studio-rate="${r}">${r}×</button>`).join("")}
            <button type="button" class="button button-outline button-small" data-dict-play="0.75">🐢 Nghe chậm</button>
          </div>
        </div>
        <form class="studio-input-form" id="studio-dict-form">
          <input type="text" id="studio-dict-input" autocomplete="off" lang="ja" placeholder="Gõ lại từ bạn vừa nghe (Kanji hoặc Hiragana)..." value="${escapeHtml(studio.dictUserInput || "")}" ${studio.dictAnswered ? "disabled" : ""}>
          <button type="submit" class="button button-primary" ${studio.dictAnswered ? "disabled" : ""}>Kiểm tra</button>
        </form>
        ${feedbackHtml}
      </div>`;
  }

  /* ---------------- MODE 3: KANJI -> HIRAGANA TYPING ---------------- */
  function initKanjiHira(entries) {
    studio.khKey = studioKey();
    const withKanji = entries.filter((e) => hasKanji(e.japanese) && (e.reading || "").trim());
    if (withKanji.length) {
      studio.khList = shuffled(withKanji);
      studio.khOnlyKanjiFallback = false;
    } else {
      studio.khList = shuffled(entries.filter((e) => (e.reading || e.japanese || "").trim()));
      studio.khOnlyKanjiFallback = true;
    }
    studio.khIndex = 0;
    studio.khAnswered = false;
    studio.khLastCorrect = false;
    studio.khStreak = 0;
    studio.khCorrect = 0;
    studio.khUserInput = "";
  }

  function renderKanjiHiraMode(entries) {
    if (studio.khKey !== studioKey() || !studio.khList.length) {
      initKanjiHira(entries);
    }
    if (!studio.khList.length) {
      return `<div class="studio-empty"><h3>Sổ từ chưa có cách đọc Hiragana</h3><p>Hãy bổ sung cách đọc (reading) cho các từ để luyện gõ Kanji → Hiragana.</p></div>`;
    }
    if (studio.khIndex >= studio.khList.length) {
      const pct = Math.round((studio.khCorrect / studio.khList.length) * 100);
      return `
        <div class="studio-complete-card">
          <p class="eyebrow">HOÀN THÀNH KANJI → HIRAGANA 漢→あ</p>
          <h3>Bạn gõ đúng ${studio.khCorrect} / ${studio.khList.length} từ (${pct}%)</h3>
          <button type="button" class="button button-primary" data-kh-restart>↺ Luyện lại vòng mới</button>
        </div>`;
    }

    const e = studio.khList[studio.khIndex];
    const hv = getHanVietDisplay(e);
    const pct = Math.round(((studio.khIndex + 1) / studio.khList.length) * 100);
    const targetReading = (e.reading || e.japanese || "").trim();

    let feedbackHtml = "";
    if (studio.khAnswered) {
      const diffHtml = studio.khLastCorrect ? "" : `<div class="char-diff-box"><span>Kiểm tra từng chữ:</span> ${buildCharDiffHtml(targetReading, studio.khUserInput)}</div>`;
      const iv = predictAnkiIntervals(e);
      feedbackHtml = `
        <div class="studio-feedback ${studio.khLastCorrect ? "is-ok" : "is-err"}">
          <div class="studio-feedback-head">
            <strong>${studio.khLastCorrect ? `✓ Chính xác! Chuỗi đúng: ${studio.khStreak} 🔥` : "✕ Chưa đúng — xem chỗ sai bên dưới"}</strong>
            <button type="button" class="button button-primary button-small" data-kh-next>Từ tiếp theo →</button>
          </div>
          ${diffHtml}
          <div class="studio-answer-reveal">
            <strong lang="ja">${escapeHtml(e.japanese)}</strong>
            <span lang="ja">→ <b>${escapeHtml(targetReading)}</b></span>
            ${hv ? `<span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
            <p>${escapeHtml(e.vietnamese || "")}</p>
          </div>
          <div class="studio-anki-inline">
            <small>Đánh giá Anki:</small>
            <button type="button" class="anki-mini-btn is-again" data-studio-anki="${e.id}" data-rate="AGAIN">Lại (${iv.AGAIN})</button>
            <button type="button" class="anki-mini-btn is-hard" data-studio-anki="${e.id}" data-rate="HARD">Khó (${iv.HARD})</button>
            <button type="button" class="anki-mini-btn is-good" data-studio-anki="${e.id}" data-rate="GOOD">Tốt (${iv.GOOD})</button>
            <button type="button" class="anki-mini-btn is-easy" data-studio-anki="${e.id}" data-rate="EASY">Dễ (${iv.EASY})</button>
          </div>
        </div>`;
    }

    return `
      <div class="studio-card">
        <div class="studio-card-meta">
          <span class="studio-stage-pill">漢→あ Gõ Kanji sang Hiragana${studio.khOnlyKanjiFallback ? " (cả bộ)" : ""}</span>
          <span>${studio.khIndex + 1} / ${studio.khList.length} · 🔥 Chuỗi ${studio.khStreak}</span>
        </div>
        <div class="fc-progress-track"><div class="fc-progress-fill" style="width:${pct}%"></div></div>
        <div class="studio-prompt-box">
          <div class="studio-prompt-actions">
            <button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}" title="Đánh dấu từ khó">${e.starred ? "★" : "☆"}</button>
            <button type="button" class="preset-chip ${studio.khShowHint ? "is-active" : ""}" data-kh-hint-toggle>💡 Gợi ý</button>
          </div>
          <strong class="studio-big-word" lang="ja">${escapeHtml(e.japanese)}</strong>
          ${studio.khShowHint ? `<div class="studio-hint-box">
            ${hv ? `<span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
            <span>${escapeHtml(e.vietnamese || "Chưa có nghĩa")}</span>
          </div>` : ""}
        </div>
        <form class="studio-input-form" id="studio-kh-form">
          <input type="text" id="studio-kh-input" autocomplete="off" lang="ja" placeholder="Gõ cách đọc bằng Hiragana (VD: ようけんていぎ)..." value="${escapeHtml(studio.khUserInput || "")}" ${studio.khAnswered ? "disabled" : ""}>
          <button type="submit" class="button button-primary" ${studio.khAnswered ? "disabled" : ""}>Kiểm tra</button>
        </form>
        ${feedbackHtml}
      </div>`;
  }

  /* ---------------- MODE 4: QUIZLET PLUS TEST GENERATOR ---------------- */
  function buildTestQuestions(entries, allPool, onlyEntries = null) {
    const src = onlyEntries && onlyEntries.length ? shuffled(onlyEntries) : shuffled(entries);
    const maxCount = studio.testConfig.count === "all" ? src.length : Math.min(src.length, Number(studio.testConfig.count) || 10);
    const selected = src.slice(0, maxCount);
    const pool = allPool.length >= 2 ? allPool : entries;

    const enabledTypes = Object.entries(studio.testConfig.types).filter(([, on]) => on).map(([k]) => k);
    if (!enabledTypes.length) enabledTypes.push("mcq");

    const questions = selected.map((entry, idx) => {
      let qType = enabledTypes[idx % enabledTypes.length];
      if (qType === "kh" && !entry.reading) qType = "write";
      if (qType === "mcq" || qType === "tf") {
        const others = shuffled(pool.filter((x) => x.id !== entry.id));
        if (qType === "tf") {
          const isTrue = Math.random() >= 0.5 || !others.length;
          const shownMeaning = isTrue ? (entry.vietnamese || entry.reading) : (others[0].vietnamese || others[0].reading);
          return { id: `q-${idx}`, type: "tf", entry, shownMeaning, isTrue };
        }
        const opts = shuffled([entry, ...others.slice(0, 3)]).map((x) => ({
          id: String(x.id),
          label: x.vietnamese || x.reading || x.japanese
        }));
        return { id: `q-${idx}`, type: "mcq", entry, options: opts };
      }
      return { id: `q-${idx}`, type: qType, entry };
    });

    studio.testQuestions = questions;
    studio.testAnswers = {};
    studio.testSubmitted = false;
    studio.testScore = 0;
  }

  function isTestQuestionCorrect(q, ans) {
    const a = String(ans || "").trim();
    if (!a) return false;
    const e = q.entry;
    if (q.type === "mcq") return a === String(e.id);
    if (q.type === "tf") return a === String(q.isTrue);
    if (q.type === "dictation") {
      const n = normalizeToHiragana(a);
      return n === normalizeToHiragana(e.japanese) || (e.reading && n === normalizeToHiragana(e.reading));
    }
    if (q.type === "kh") {
      const target = e.reading || e.japanese;
      return normalizeToHiragana(a) === normalizeToHiragana(target);
    }
    if (q.type === "write") {
      const na = normalizeLoose(a);
      const meanings = String(e.vietnamese || "").split(/[,;/]+/).map(normalizeLoose).filter(Boolean);
      return meanings.some((m) => m === na || (na.length >= 2 && m.includes(na)));
    }
    return false;
  }

  function renderTestMode(entries, allPool) {
    const cfg = studio.testConfig;
    if (!studio.testQuestions.length) {
      return `
        <div class="studio-card studio-test-setup">
          <div class="studio-card-meta">
            <span class="studio-stage-pill">📝 Tạo đề kiểm tra tự chấm (Quizlet Plus Test)</span>
            <span>Có ${entries.length} từ trong phạm vi hiện tại</span>
          </div>
          <div class="test-config-grid">
            <label>Số lượng câu hỏi
              <select id="test-count-select" class="deck-filter">
                ${[5, 10, 20, "all"].map((v) => `<option value="${v}" ${String(cfg.count) === String(v) ? "selected" : ""}>${v === "all" ? `Tất cả (${entries.length} câu)` : `${v} câu`}</option>`).join("")}
              </select>
            </label>
            <div class="test-type-group">
              <span>Dạng câu hỏi đưa vào đề:</span>
              <div class="test-type-checks">
                <label><input type="checkbox" data-test-type="mcq" ${cfg.types.mcq ? "checked" : ""}> Trắc nghiệm</label>
                <label><input type="checkbox" data-test-type="tf" ${cfg.types.tf ? "checked" : ""}> Đúng / Sai</label>
                <label><input type="checkbox" data-test-type="dictation" ${cfg.types.dictation ? "checked" : ""}> Nghe chép chính tả</label>
                <label><input type="checkbox" data-test-type="kh" ${cfg.types.kh ? "checked" : ""}> Kanji → Hiragana</label>
                <label><input type="checkbox" data-test-type="write" ${cfg.types.write ? "checked" : ""}> Gõ nghĩa Việt</label>
              </div>
            </div>
          </div>
          <button type="button" class="button button-primary button-full" data-test-generate>🚀 Bắt đầu làm bài kiểm tra</button>
        </div>`;
    }

    const total = studio.testQuestions.length;
    const wrongQuestions = studio.testSubmitted
      ? studio.testQuestions.filter((q) => !isTestQuestionCorrect(q, studio.testAnswers[q.id]))
      : [];
    const pct = total ? Math.round((studio.testScore / total) * 100) : 0;

    const resultBanner = studio.testSubmitted ? `
      <div class="test-result-banner ${pct >= 80 ? "is-great" : pct >= 50 ? "is-mid" : "is-low"}">
        <div>
          <p class="eyebrow">KẾT QUẢ BÀI KIỂM TRA</p>
          <h3>${studio.testScore} / ${total} câu đúng (${pct}%)</h3>
        </div>
        <div class="test-result-actions">
          ${wrongQuestions.length ? `<button type="button" class="button button-primary" data-test-retry-wrong>↻ Làm lại ${wrongQuestions.length} câu sai</button>` : ""}
          <button type="button" class="button button-outline" data-test-new>＋ Tạo đề mới</button>
        </div>
      </div>` : "";

    const itemsHtml = studio.testQuestions.map((q, idx) => {
      const e = q.entry;
      const ans = studio.testAnswers[q.id] || "";
      const correct = studio.testSubmitted ? isTestQuestionCorrect(q, ans) : null;
      const hv = getHanVietDisplay(e);
      const typeLabel = q.type === "mcq" ? "Trắc nghiệm" : q.type === "tf" ? "Đúng / Sai" : q.type === "dictation" ? "Nghe chép chính tả" : q.type === "kh" ? "Kanji → Hiragana" : "Gõ nghĩa Việt";

      let controlHtml = "";
      if (q.type === "mcq") {
        controlHtml = `<div class="test-mcq-grid">${q.options.map((opt) => {
          const picked = ans === opt.id;
          let cls = picked ? "is-picked" : "";
          if (studio.testSubmitted) {
            if (opt.id === String(e.id)) cls = "is-correct";
            else if (picked) cls = "is-wrong";
          }
          return `<button type="button" class="test-opt-btn ${cls}" data-test-pick="${q.id}" data-value="${escapeHtml(opt.id)}" ${studio.testSubmitted ? "disabled" : ""}>${escapeHtml(opt.label)}</button>`;
        }).join("")}</div>`;
      } else if (q.type === "tf") {
        controlHtml = `<div class="test-tf-row">
          ${[["true", "✓ Đúng"], ["false", "✕ Sai"]].map(([val, lbl]) => {
            const picked = ans === val;
            let cls = picked ? "is-picked" : "";
            if (studio.testSubmitted) {
              if (val === String(q.isTrue)) cls = "is-correct";
              else if (picked) cls = "is-wrong";
            }
            return `<button type="button" class="test-opt-btn ${cls}" data-test-pick="${q.id}" data-value="${val}" ${studio.testSubmitted ? "disabled" : ""}>${lbl}</button>`;
          }).join("")}
        </div>`;
      } else {
        const placeholder = q.type === "dictation" ? "Nghe và gõ Kanji hoặc Hiragana..." : q.type === "kh" ? "Gõ cách đọc Hiragana..." : "Gõ nghĩa tiếng Việt...";
        controlHtml = `<input type="text" class="test-text-input" data-test-input="${q.id}" value="${escapeHtml(ans)}" placeholder="${placeholder}" ${studio.testSubmitted ? "disabled" : ""}>`;
      }

      const promptHtml = q.type === "dictation"
        ? `<div class="test-audio-row"><button type="button" class="button button-outline button-small" data-studio-speak="${escapeHtml(e.japanese)}">🔊 Nghe từ câu ${idx + 1}</button><button type="button" class="preset-chip" data-test-play-slow="${escapeHtml(e.japanese)}">0.75×</button></div>`
        : q.type === "tf"
          ? `<div class="test-prompt-line"><strong lang="ja">${escapeHtml(e.japanese)}</strong> <span class="test-eq">＝</span> <em>${escapeHtml(q.shownMeaning)}</em></div>`
          : `<div class="test-prompt-line"><strong lang="ja">${escapeHtml(e.japanese)}</strong>${q.type !== "kh" && e.reading ? ` <small lang="ja">(${escapeHtml(e.reading)})</small>` : ""}</div>`;

      const keyHtml = studio.testSubmitted ? `
        <div class="test-answer-key ${correct ? "is-ok" : "is-err"}">
          <strong>${correct ? "✓ Đúng" : "✕ Sai"}</strong> ·
          <span lang="ja">${escapeHtml(e.japanese)}</span>
          ${e.reading ? `(<span lang="ja">${escapeHtml(e.reading)}</span>)` : ""}
          ${hv ? `· <span class="fc-hanviet-badge">漢 ${escapeHtml(hv)}</span>` : ""}
          · ${escapeHtml(e.vietnamese || "")}
        </div>` : "";

      return `
        <article class="test-q-card ${studio.testSubmitted ? (correct ? "is-ok" : "is-err") : ""}">
          <div class="test-q-head"><span>Câu ${idx + 1} · ${typeLabel}</span><button type="button" class="fc-star-btn ${e.starred ? "is-active" : ""}" data-studio-star="${e.id}">${e.starred ? "★" : "☆"}</button></div>
          ${promptHtml}
          ${controlHtml}
          ${keyHtml}
        </article>`;
    }).join("");

    return `
      <div class="test-sheet">
        ${resultBanner}
        <div class="test-sheet-list">${itemsHtml}</div>
        ${!studio.testSubmitted ? `<div class="test-submit-bar">
          <button type="button" class="button button-outline" data-test-new>Đổi cấu hình đề</button>
          <button type="button" class="button button-primary" data-test-submit>✓ Nộp bài &amp; Chấm điểm</button>
        </div>` : ""}
      </div>`;
  }

  /* =================================================================
     EVENT DELEGATION
     ================================================================= */
  function handleClick(event) {
    const modeBtn = event.target.closest("[data-studio-mode]");
    if (modeBtn) {
      studio.mode = modeBtn.dataset.studioMode;
      renderStudio();
      if (studio.mode === "dictation" && studio.dictList[studio.dictIndex]) {
        speakWithRate(studio.dictList[studio.dictIndex].japanese, studio.rate);
      }
      return;
    }

    const scopeBtn = event.target.closest("[data-studio-scope]");
    if (scopeBtn) {
      studio.scope = scopeBtn.dataset.studioScope;
      studio.learnKey = "";
      studio.dictKey = "";
      studio.khKey = "";
      studio.testQuestions = [];
      renderStudio();
      return;
    }

    const starBtn = event.target.closest("[data-studio-star]");
    if (starBtn) {
      event.stopPropagation();
      toggleVocabStar(starBtn.dataset.studioStar);
      return;
    }

    const speakBtn = event.target.closest("[data-studio-speak]");
    if (speakBtn) {
      speakWithRate(speakBtn.dataset.studioSpeak, studio.rate);
      return;
    }

    const rateBtn = event.target.closest("[data-studio-rate]");
    if (rateBtn) {
      studio.rate = Number(rateBtn.dataset.studioRate) || 1.0;
      renderStudio();
      const cur = studio.dictList[studio.dictIndex];
      if (studio.mode === "dictation" && cur) speakWithRate(cur.japanese, studio.rate);
      return;
    }

    const ankiBtn = event.target.closest("[data-studio-anki]");
    if (ankiBtn) {
      submitAnkiReview(ankiBtn.dataset.studioAnki, ankiBtn.dataset.rate);
      return;
    }

    // LEARN MODE TYPE SWITCH
    const learnTypeBtn = event.target.closest("[data-learn-type]");
    if (learnTypeBtn) {
      const nextType = learnTypeBtn.dataset.learnType === "mcq-only" ? "mcq-only" : "mixed";
      if (studio.learnModeType !== nextType) {
        studio.learnModeType = nextType;
        initLearnQueue(getStudioEntries());
        renderStudio();
        toast(nextType === "mcq-only"
          ? "Đã chuyển sang chế độ Chỉ trắc nghiệm."
          : "Đã chuyển sang chế độ Trắc nghiệm + Tự gõ nghĩa.", "info", 2000);
      }
      return;
    }

    // LEARN MODE
    const learnMcq = event.target.closest("[data-learn-mcq]");
    if (learnMcq && studio.learnActive && !studio.learnAnswered) {
      const ok = String(learnMcq.dataset.learnMcq) === String(studio.learnActive.entry.id);
      studio.learnAnswered = true;
      studio.learnLastCorrect = ok;
      if (ok) {
        studio.learnCorrect++;
        if (studio.learnModeType === "mcq-only") {
          studio.learnActive.mastered = true;
          submitAnkiReview(studio.learnActive.entry.id, "GOOD", { silent: true });
          window.recordVocabReward?.({ entryId: studio.learnActive.entry.id, gameMode: "adaptive-learn", combo: studio.learnCorrect });
        } else {
          studio.learnActive.stage = "write";
        }
      } else {
        studio.learnWrong++;
        requeueLearnItemAfterTwo(studio.learnActive);
        submitAnkiReview(studio.learnActive.entry.id, "AGAIN", { silent: true });
      }
      renderStudio();
      return;
    }

    if (event.target.closest("[data-learn-next]")) {
      pickNextLearnItem(getStudioBaseEntries());
      renderStudio();
      if (!studio.learnActive) {
        const total = studio.learnQueue.length;
        const okCount = studio.learnQueue.filter((it) => it.mastered).length;
        finishStudioActivity({
          gameMode: "adaptive-learn",
          title: "Hoàn thành Học thích ứng!",
          correctCount: okCount,
          totalCount: total,
          onRestart: () => {
            initLearnQueue(getStudioEntries());
            renderStudio();
          }
        });
      } else {
        setTimeout(() => $("#studio-learn-input")?.focus(), 40);
      }
      return;
    }

    if (event.target.closest("[data-learn-restart]")) {
      initLearnQueue(getStudioEntries());
      renderStudio();
      return;
    }

    // DICTATION MODE
    const dictPlay = event.target.closest("[data-dict-play]");
    if (dictPlay && studio.dictList[studio.dictIndex]) {
      speakWithRate(studio.dictList[studio.dictIndex].japanese, Number(dictPlay.dataset.dictPlay) || studio.rate);
      return;
    }

    if (event.target.closest("[data-dict-next]")) {
      studio.dictIndex++;
      studio.dictAnswered = false;
      studio.dictUserInput = "";
      renderStudio();
      if (studio.dictIndex >= studio.dictList.length) {
        finishStudioActivity({
          gameMode: "dictation",
          title: "Hoàn thành Nghe chép chính tả!",
          correctCount: studio.dictCorrect,
          totalCount: studio.dictList.length,
          onRestart: () => {
            initDictation(getStudioEntries());
            renderStudio();
          }
        });
      } else {
        if (studio.dictList[studio.dictIndex]) speakWithRate(studio.dictList[studio.dictIndex].japanese, studio.rate);
        setTimeout(() => $("#studio-dict-input")?.focus(), 40);
      }
      return;
    }

    if (event.target.closest("[data-dict-restart]")) {
      initDictation(getStudioEntries());
      renderStudio();
      if (studio.dictList[0]) speakWithRate(studio.dictList[0].japanese, studio.rate);
      return;
    }

    // KANJI -> HIRAGANA MODE
    if (event.target.closest("[data-kh-hint-toggle]")) {
      studio.khShowHint = !studio.khShowHint;
      renderStudio();
      return;
    }

    if (event.target.closest("[data-kh-next]")) {
      studio.khIndex++;
      studio.khAnswered = false;
      studio.khUserInput = "";
      renderStudio();
      if (studio.khIndex >= studio.khList.length) {
        finishStudioActivity({
          gameMode: "kanji-hira",
          title: "Hoàn thành luyện gõ Kanji → Hiragana!",
          correctCount: studio.khCorrect,
          totalCount: studio.khList.length,
          onRestart: () => {
            initKanjiHira(getStudioEntries());
            renderStudio();
          }
        });
      } else {
        setTimeout(() => $("#studio-kh-input")?.focus(), 40);
      }
      return;
    }

    if (event.target.closest("[data-kh-restart]")) {
      initKanjiHira(getStudioEntries());
      renderStudio();
      return;
    }

    // TEST MODE
    if (event.target.closest("[data-test-generate]")) {
      buildTestQuestions(getStudioEntries(), getStudioBaseEntries());
      renderStudio();
      return;
    }

    if (event.target.closest("[data-test-new]")) {
      studio.testQuestions = [];
      studio.testSubmitted = false;
      renderStudio();
      return;
    }

    const playSlow = event.target.closest("[data-test-play-slow]");
    if (playSlow) {
      speakWithRate(playSlow.dataset.testPlaySlow, 0.75);
      return;
    }

    const pick = event.target.closest("[data-test-pick]");
    if (pick && !studio.testSubmitted) {
      studio.testAnswers[pick.dataset.testPick] = pick.dataset.value;
      renderStudio();
      return;
    }

    if (event.target.closest("[data-test-submit]")) {
      let score = 0;
      const correctEntries = [];
      studio.testQuestions.forEach((q) => {
        const ok = isTestQuestionCorrect(q, studio.testAnswers[q.id]);
        if (ok) {
          score++;
          correctEntries.push(q.entry);
        }
        submitAnkiReview(q.entry.id, ok ? "GOOD" : "AGAIN", { silent: true });
      });
      studio.testScore = score;
      studio.testSubmitted = true;
      renderStudio();
      const total = studio.testQuestions.length;
      const rewardCalls = correctEntries.slice(0, 10).map((entry, idx) =>
        window.recordVocabReward?.({ entryId: entry.id, gameMode: "quizlet-test", combo: idx + 1 })
      );
      Promise.all(rewardCalls).then(async (rewards) => {
        const ptsFromAnswers = rewards.reduce((sum, r) => sum + (Number(r?.awardedPoints) || 0), 0);
        const bonusRes = typeof recordGameSessionBonus === "function"
          ? await recordGameSessionBonus({ gameMode: "quizlet-test", correctCount: score, totalCount: total })
          : null;
        const totalPts = ptsFromAnswers + (Number(bonusRes?.awardedPoints) || 0);
        window.refreshDashboardStats?.({ triggerCelebration: true });
        if (typeof window.showQuizCompletionCelebration === "function") {
          window.showQuizCompletionCelebration({
            eyebrow: "QUIZLET TEST · HOÀN THÀNH",
            title: "Đã hoàn thành bài kiểm tra!",
            correctCount: score,
            totalCount: total,
            xpEarned: totalPts,
            pointsEarned: totalPts,
            primaryLabel: "＋ Tạo đề mới",
            onPrimary: () => {
              studio.testQuestions = [];
              studio.testSubmitted = false;
              renderStudio();
            },
            secondaryLabel: "Xem chi tiết đáp án"
          });
        }
      });
      toast(`Đã chấm xong: ${score}/${total} câu đúng!`, score / total >= 0.7 ? "success" : "info");
      return;
    }

    if (event.target.closest("[data-test-retry-wrong]")) {
      const wrongEntries = studio.testQuestions
        .filter((q) => !isTestQuestionCorrect(q, studio.testAnswers[q.id]))
        .map((q) => q.entry);
      if (wrongEntries.length) {
        buildTestQuestions(getStudioEntries(), getStudioBaseEntries(), wrongEntries);
        renderStudio();
      }
    }
  }

  function requeueLearnItemAfterTwo(item) {
    const idx = studio.learnQueue.indexOf(item);
    if (idx === -1) return;
    studio.learnQueue.splice(idx, 1);
    const insertAt = Math.min(studio.learnQueue.length, idx + 2);
    studio.learnQueue.splice(insertAt, 0, item);
  }

  function handleSubmit(event) {
    if (event.target.id === "studio-learn-write-form") {
      event.preventDefault();
      if (!studio.learnActive || studio.learnAnswered) return;
      const val = ($("#studio-learn-input")?.value || "").trim();
      const e = studio.learnActive.entry;
      const normVal = normalizeLoose(val);
      const meanings = String(e.vietnamese || "").split(/[,;/]+/).map(normalizeLoose).filter(Boolean);
      const ok = Boolean(val) && (
        meanings.some((m) => m === normVal || (normVal.length >= 2 && m.includes(normVal)))
        || normalizeToHiragana(val) === normalizeToHiragana(e.reading || "")
        || normalizeToHiragana(val) === normalizeToHiragana(e.japanese || "")
      );
      studio.learnAnswered = true;
      studio.learnLastCorrect = ok;
      if (ok) {
        studio.learnCorrect++;
        studio.learnActive.mastered = true;
        submitAnkiReview(e.id, "GOOD", { silent: true });
        window.recordVocabReward?.({ entryId: e.id, gameMode: "adaptive-learn", combo: studio.learnCorrect });
      } else {
        studio.learnWrong++;
        requeueLearnItemAfterTwo(studio.learnActive);
        submitAnkiReview(e.id, "AGAIN", { silent: true });
      }
      renderStudio();
      return;
    }

    if (event.target.id === "studio-dict-form") {
      event.preventDefault();
      if (studio.dictAnswered || !studio.dictList[studio.dictIndex]) return;
      const e = studio.dictList[studio.dictIndex];
      const raw = ($("#studio-dict-input")?.value || "").trim();
      studio.dictUserInput = raw;
      const normIn = normalizeToHiragana(raw);
      const ok = Boolean(normIn) && (
        normIn === normalizeToHiragana(e.japanese)
        || (Boolean(e.reading) && normIn === normalizeToHiragana(e.reading))
      );
      studio.dictAnswered = true;
      studio.dictLastCorrect = ok;
      if (ok) {
        studio.dictCorrect++;
        window.recordVocabReward?.({ entryId: e.id, gameMode: "dictation", combo: studio.dictCorrect });
      }
      submitAnkiReview(e.id, ok ? "GOOD" : "AGAIN", { silent: true });
      renderStudio();
      return;
    }

    if (event.target.id === "studio-kh-form") {
      event.preventDefault();
      if (studio.khAnswered || !studio.khList[studio.khIndex]) return;
      const e = studio.khList[studio.khIndex];
      const raw = ($("#studio-kh-input")?.value || "").trim();
      studio.khUserInput = raw;
      const target = (e.reading || e.japanese || "").trim();
      const ok = Boolean(raw) && normalizeToHiragana(raw) === normalizeToHiragana(target);
      studio.khAnswered = true;
      studio.khLastCorrect = ok;
      if (ok) {
        studio.khCorrect++;
        studio.khStreak++;
        window.recordVocabReward?.({ entryId: e.id, gameMode: "kanji-hira", combo: studio.khStreak });
      } else {
        studio.khStreak = 0;
      }
      speakWithRate(e.japanese, studio.rate);
      submitAnkiReview(e.id, ok ? "GOOD" : "AGAIN", { silent: true });
      renderStudio();
    }
  }

  function handleChange(event) {
    if (event.target.id === "studio-book-select") {
      state.studyBook = event.target.value;
      ["#flashcard-book-select", "#quiz-book-select"].forEach((sel) => {
        const el = $(sel);
        if (el) el.value = state.studyBook;
      });
      studio.learnKey = "";
      studio.dictKey = "";
      studio.khKey = "";
      studio.testQuestions = [];
      renderStudio();
      return;
    }
    if (event.target.id === "test-count-select") {
      studio.testConfig.count = event.target.value === "all" ? "all" : Number(event.target.value) || 10;
      return;
    }
    const typeCb = event.target.closest("[data-test-type]");
    if (typeCb) {
      studio.testConfig.types[typeCb.dataset.testType] = typeCb.checked;
    }
  }

  function handleInput(event) {
    const ti = event.target.closest("[data-test-input]");
    if (ti && !studio.testSubmitted) {
      studio.testAnswers[ti.dataset.testInput] = ti.value;
    }
  }

  function handleKeydown(event) {
    const vocabView = $("#view-vocabulary");
    if (!vocabView?.classList.contains("active") || state.vocabTab !== "study") return;
    const active = document.activeElement;
    const typing = active && (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) || active.isContentEditable);

    if (studio.mode === "dictation" && !typing) {
      const cur = studio.dictList[studio.dictIndex];
      if (!cur) return;
      if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        speakWithRate(cur.japanese, studio.rate);
      } else if (event.key === "s" || event.key === "S") {
        event.preventDefault();
        speakWithRate(cur.japanese, 0.75);
      }
    }

    if (studio.mode === "learn" && studio.learnActive?.stage === "mcq" && !studio.learnAnswered && !typing) {
      const idx = Number(event.key) - 1;
      if (idx >= 0 && idx < studio.learnOptions.length) {
        const opt = studio.learnOptions[idx];
        const btn = document.querySelector(`[data-learn-mcq="${opt.id}"]`);
        btn?.click();
      }
    }
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("submit", handleSubmit);
  document.addEventListener("change", handleChange);
  document.addEventListener("input", handleInput);
  document.addEventListener("keydown", handleKeydown);

  // Public helpers consumed by vocabulary.js & other modules
  window.kotobaLookupHanViet = lookupHanViet;
  window.kotobaNormalizeHiragana = normalizeToHiragana;
  window.kotobaSpeakWithRate = speakWithRate;
  window.kotobaPredictAnkiIntervals = predictAnkiIntervals;
  window.kotobaAnkiBucket = ankiBucket;
  window.kotobaSubmitAnkiReview = submitAnkiReview;
  window.kotobaToggleVocabStar = toggleVocabStar;
  window.kotobaEditVocabHanViet = editVocabHanViet;
  window.renderQuizletAnkiStudio = renderStudio;
})();
