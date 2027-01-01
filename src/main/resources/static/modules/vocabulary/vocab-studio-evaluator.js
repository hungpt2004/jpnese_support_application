/* =====================================================================
   KOTOBA VOCAB STUDIO EVALUATOR & ANKI SM-2 HELPERS
   (Han-Viet lookup, Vietnamese semantic matcher, SM-2 predictor, star/edit APIs)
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
    const collapsed = String(raw || "").trim().replace(/[\u3000\s]+/g, "");
    const hira = typeof window.kotobaKataToHira === "function"
      ? window.kotobaKataToHira(collapsed)
      : collapsed.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
    return hira.toLowerCase();
  }

  function normalizeLoose(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[\u3000\s.,!?;:。、！？「」『』（）()\[\]{}"'""''–\-]+/g, " ")
      .trim();
  }

  function stripViAccents(raw) {
    return typeof window.kotobaFoldVietnamese === "function"
      ? window.kotobaFoldVietnamese(raw, { lower: false })
      : String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
  }

  const VI_STOP_WORDS = new Set([
    "bài", "cái", "chiếc", "cuốn", "quyển", "tờ", "bức", "tấm", "cục", "viên", "món",
    "việc", "sự", "tính", "một", "những", "các", "của", "cho", "được", "bị", "là",
    "này", "đó", "kia", "ấy", "nhé", "nha", "ạ", "để", "về", "trong", "với"
  ]);

  const VI_SYNONYM_PHRASES = [
    [["xem lại", "nhìn lại", "rà soát", "kiểm tra lại", "xem xét lại"], "_syn_review_"],
    [["hoàn thành", "hoàn tất", "làm xong", "kết thúc xong"], "_syn_complete_"],
    [["bắt đầu", "khởi đầu", "mở đầu"], "_syn_start_"],
    [["kết thúc", "chấm dứt"], "_syn_end_"],
    [["chỉnh sửa", "sửa chữa", "tu sửa"], "_syn_fix_"],
    [["gia tăng", "tăng lên", "tăng cường"], "_syn_increase_"],
    [["cắt giảm", "giảm bớt", "hạ xuống"], "_syn_decrease_"],
    [["hỗ trợ", "giúp đỡ", "trợ giúp"], "_syn_help_"],
    [["tìm kiếm", "tra cứu"], "_syn_search_"],
    [["nắm bắt", "hiểu rõ", "nắm được"], "_syn_understand_"],
    [["lựa chọn", "chọn lựa"], "chọn"],
    [["xác nhận", "kiểm tra", "check"], "_syn_verify_"],
    [["trả lời", "phản hồi", "hồi đáp"], "_syn_reply_"],
    [["thực hiện", "tiến hành", "làm thử"], "_syn_execute_"],
    [["thay đổi", "biến đổi", "đổi mới"], "_syn_change_"],
    [["duy trì", "giữ gìn", "bảo quản"], "_syn_maintain_"],
    [["ghi nhớ", "nhớ kỹ"], "_syn_remember_"],
    [["lo lắng", "bất an", "bận tâm"], "_syn_worry_"],
    [["nhanh chóng", "mau lẹ"], "_syn_fast_"],
    [["quan trọng", "trọng yếu"], "_syn_important_"],
    [["cần thiết", "thiết yếu"], "_syn_necessary_"]
  ];

  const VI_SINGLE_SYNONYMS = {
    "xem": "_syn_look_",
    "nhìn": "_syn_look_",
    "sửa": "_syn_fix_",
    "giúp": "_syn_help_",
    "hiểu": "_syn_understand_",
    "nhớ": "_syn_remember_",
    "đổi": "_syn_change_",
    "giữ": "_syn_maintain_"
  };

  const VI_STOP_WORDS_BARE = new Set([...VI_STOP_WORDS].map(stripViAccents));
  const VI_SINGLE_SYNONYMS_BARE = Object.fromEntries(
    Object.entries(VI_SINGLE_SYNONYMS).map(([k, v]) => [stripViAccents(k), v])
  );

  function canonicalizeViPhrase(raw, stripAccents = false) {
    let s = normalizeLoose(String(raw || "").replace(/\([^)]*\)/g, " "));
    if (stripAccents) s = stripViAccents(s);
    for (const [variants, canon] of VI_SYNONYM_PHRASES) {
      for (const rawVar of variants) {
        const v = stripAccents ? stripViAccents(rawVar) : rawVar;
        if (s === v || s.includes(v)) {
          s = s.split(v).join(` ${canon} `);
        }
      }
    }
    return normalizeLoose(s);
  }

  function extractCoreTokens(raw, { applySynonyms = true, stripAccents = false } = {}) {
    let text = normalizeLoose(String(raw || "").replace(/\([^)]*\)/g, " "));
    if (stripAccents) text = stripViAccents(text);
    if (applySynonyms) text = canonicalizeViPhrase(text, stripAccents);
    const synMap = stripAccents ? VI_SINGLE_SYNONYMS_BARE : VI_SINGLE_SYNONYMS;
    const stopSet = stripAccents ? VI_STOP_WORDS_BARE : VI_STOP_WORDS;
    const rawTokens = text.split(/\s+/).filter(Boolean).map((tok) => {
      if (applySynonyms && synMap[tok]) return synMap[tok];
      return tok;
    });
    const stripped = rawTokens.filter((t) => !stopSet.has(t));
    return stripped.length >= 1 ? stripped : rawTokens;
  }

  function levenshteinDistance(a, b) {
    const s = String(a || "");
    const t = String(b || "");
    if (s === t) return 0;
    if (!s.length) return t.length;
    if (!t.length) return s.length;
    const dp = Array.from({ length: t.length + 1 }, (_, i) => i);
    for (let i = 1; i <= s.length; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= t.length; j++) {
        const temp = dp[j];
        dp[j] = s[i - 1] === t[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[j], dp[j - 1]);
        prev = temp;
      }
    }
    return dp[t.length];
  }

  function tokenPairMatches(tUser, tTarget, allowFuzzy) {
    if (tUser === tTarget) return true;
    if (stripViAccents(tUser) === stripViAccents(tTarget)) return true;
    if (allowFuzzy && Math.min(tUser.length, tTarget.length) >= 4) {
      return levenshteinDistance(stripViAccents(tUser), stripViAccents(tTarget)) <= 1;
    }
    return false;
  }

  function evaluateMeaningAnswer(expectedVietnamese, userInput) {
    const rawUser = String(userInput || "").trim();
    const normUser = normalizeLoose(rawUser);
    if (!normUser) return { matched: false, exact: false, method: "none" };

    const rawExpected = String(expectedVietnamese || "").trim();
    if (!rawExpected) return { matched: false, exact: false, method: "none" };

    const candidates = rawExpected
      .split(/[,;/・、]+/)
      .map((c) => c.trim())
      .filter(Boolean);
    const fullClean = rawExpected.replace(/[,;/・、]+/g, " ").trim();
    if (fullClean && !candidates.includes(fullClean)) {
      candidates.push(fullClean);
    }

    // 1. Exact or direct substring match (original behavior)
    for (const cand of candidates) {
      const nc = normalizeLoose(cand.replace(/\([^)]*\)/g, " "));
      if (!nc) continue;
      if (nc === normUser || (normUser.length >= 2 && nc.includes(normUser))) {
        return { matched: true, exact: nc === normUser, method: nc === normUser ? "exact" : "normalized" };
      }
    }

    // 2. Core-token & Vietnamese stop-word + synonym + fuzzy matching
    const uCore = extractCoreTokens(rawUser, { applySynonyms: true });
    const uCoreBare = extractCoreTokens(rawUser, { applySynonyms: true, stripAccents: true });

    for (const cand of candidates) {
      const tCore = extractCoreTokens(cand, { applySynonyms: true });
      const tCoreBare = extractCoreTokens(cand, { applySynonyms: true, stripAccents: true });
      if (!tCore.length || !uCore.length) continue;

      if (uCore.join(" ") === tCore.join(" ") || (uCoreBare.join(" ") === tCoreBare.join(" ") && normUser.length >= 3)) {
        return { matched: true, exact: false, method: "normalized", reason: "Khớp nghĩa chính (bỏ qua từ đệm/dấu câu)" };
      }

      const usedTarget = new Set();
      let matched = 0;
      for (const ut of uCore) {
        const idx = tCore.findIndex((tt, j) => !usedTarget.has(j) && tokenPairMatches(ut, tt, uCore.length >= 2 || ut.length >= 4));
        if (idx >= 0) {
          usedTarget.add(idx);
          matched++;
        }
      }
      const recallTarget = matched / tCore.length;
      const precisionUser = matched / uCore.length;
      const minNeeded = tCore.length === 1 ? 1 : Math.max(2, Math.ceil(tCore.length * 0.72));
      if (matched >= minNeeded && recallTarget >= 0.72 && precisionUser >= 0.65) {
        return { matched: true, exact: false, method: "synonym", reason: "Gần nghĩa / từ khóa cốt lõi trùng khớp" };
      }
    }

    // 3. Whole-string typo tolerance for single phrases (e.g. slight spelling slip)
    const bareUser = stripViAccents(normUser);
    if (bareUser.length >= 5) {
      for (const cand of candidates) {
        const bareCand = stripViAccents(normalizeLoose(cand.replace(/\([^)]*\)/g, " ")));
        if (bareCand.length >= 5) {
          const maxDist = Math.min(2, Math.floor(bareCand.length / 6));
          if (levenshteinDistance(bareUser, bareCand) <= maxDist) {
            return { matched: true, exact: false, method: "fuzzy", reason: "Chấp nhận sai chính tả nhẹ" };
          }
        }
      }
    }

    return { matched: false, exact: false, method: "none" };
  }

  function detectInputScriptMismatch(qType, rawValue) {
    const val = String(rawValue || "").trim();
    if (!val) return "";
    const hasKanaOrKanji = /[\u3040-\u30ff\u4e00-\u9faf]/.test(val);
    const hasViDiacritic = /[àáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/i.test(val);
    const hasSpaceLatinWords = /[a-z]{2,}\s+[a-z]{2,}/i.test(val);
    if (qType === "kh" && !hasKanaOrKanji && (hasViDiacritic || hasSpaceLatinWords)) {
      return "⚠ Câu này yêu cầu gõ cách đọc Hiragana (VD: みなおす), không phải nghĩa tiếng Việt.";
    }
    if (qType === "write" && hasKanaOrKanji && !/[a-zA-Z]/.test(val)) {
      return "💡 Câu này yêu cầu gõ nghĩa tiếng Việt.";
    }
    return "";
  }

  async function verifyMeaningsWithAi(items) {
    const resultsMap = new Map();
    if (!items || !items.length) return resultsMap;

    const toFetch = [];
    for (const it of items) {
      const cacheKey = `${String(it.expectedMeaning || "").trim().toLowerCase()}||${String(it.userAnswer || "").trim().toLowerCase()}`;
      if (studio.meaningCheckCache.has(cacheKey)) {
        resultsMap.set(String(it.id), studio.meaningCheckCache.get(cacheKey));
      } else {
        toFetch.push({ ...it, _cacheKey: cacheKey });
      }
    }

    if (!toFetch.length) return resultsMap;
    try {
      const payload = {
        items: toFetch.map(({ id, japanese, expectedMeaning, userAnswer }) => ({
          id: String(id),
          japanese: String(japanese || ""),
          expectedMeaning: String(expectedMeaning || ""),
          userAnswer: String(userAnswer || "")
        }))
      };
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error("AI check timeout")), 4500)
      );
      const res = await Promise.race([
        api("/api/vocabulary/check-meanings", {
          method: "POST",
          background: true,
          body: JSON.stringify(payload)
        }),
        timeoutPromise
      ]);
      const arr = Array.isArray(res?.results) ? res.results : [];
      for (const r of arr) {
        const rid = String(r.id || "");
        const verdict = {
          correct: Boolean(r.correct),
          exact: false,
          method: "ai",
          reason: String(r.reason || "").trim()
        };
        resultsMap.set(rid, verdict);
        const orig = toFetch.find((x) => String(x.id) === rid);
        if (orig) {
          if (studio.meaningCheckCache.size >= 400) studio.meaningCheckCache.clear();
          studio.meaningCheckCache.set(orig._cacheKey, verdict);
        }
      }
    } catch {
      // Graceful silent fallback: keep Layer 1 verdicts without delaying user
    }
    return resultsMap;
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
    if (!entryId) return null;
    if (window.kotobaVocabTextbooks?.isTextbookEntryId?.(entryId)) {
      const localRes = window.kotobaVocabTextbooks.updateLocalAnki(entryId, rating);
      if (typeof renderFlashcard === "function") renderFlashcard();
      if (typeof updateSrsMasteryBar === "function") updateSrsMasteryBar();
      if (!opts.silent && localRes) {
        const normalized = String(rating || "GOOD").toUpperCase();
        const label = normalized === "AGAIN" ? "Lại" : normalized === "HARD" ? "Khó" : normalized === "EASY" ? "Dễ" : "Tốt";
        toast(`Giáo trình · Anki ${label}: hẹn ôn lại sau ${localRes.nextIntervalLabel}`, "info", 2000);
      }
      return localRes;
    }
    if (!state.authenticated) return null;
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
      if (typeof res.pointsBalance === "number") {
        window.kotobaSyncPointsBalance?.(res.pointsBalance);
      }
      const earnedCoins = Number(res.pointsEarned) || 0;
      if (earnedCoins > 0) {
        window.markRewardsDirty?.();
      }
      if (typeof renderVocabularyBooks === "function") renderVocabularyBooks();
      if (typeof updateSrsMasteryBar === "function") updateSrsMasteryBar();
      window.refreshDashboardStats?.({ triggerCelebration: true });
      if (!opts.silent) {
        const label = normalized === "AGAIN" ? "Lại" : normalized === "HARD" ? "Khó" : normalized === "EASY" ? "Dễ" : "Tốt";
        if (earnedCoins > 0) {
          toast(`Anki · ${label}: ôn lại sau ${res.nextIntervalLabel} · 🪙 +${earnedCoins} xu!`, "reward", 2500);
        } else {
          toast(`Anki · ${label}: hẹn ôn lại sau ${res.nextIntervalLabel}`, "info", 2100);
        }
      }
      return res;
    } catch (error) {
      if (!opts.silent) toast(error.message || "Không lưu được lịch ôn Anki.", "error");
      return null;
    }
  }

  async function toggleVocabStar(entryId) {
    if (!entryId) return;
    if (window.kotobaVocabTextbooks?.isTextbookEntryId?.(entryId)) {
      const res = window.kotobaVocabTextbooks.toggleLocalStar(entryId);
      refreshAllVocabViews();
      toast(res?.starred ? "Đã thêm vào ★ Từ khó" : "Đã bỏ dấu ★ Từ khó", "info", 1600);
      return;
    }
    if (!state.authenticated) return;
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
    const next = await window.kotobaPrompt({
      eyebrow: "CẬP NHẬT ÂM HÁN VIỆT",
      title: `Âm / nghĩa Hán Việt cho “${entry.japanese}”`,
      inputLabel: "Âm Hán Việt",
      defaultValue: current,
      placeholder: "VD: NHẬT BẢN… (để trống để dùng gợi ý tự động)",
      confirmText: "Lưu Hán Việt",
      cancelText: "Hủy",
      allowEmpty: true
    });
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


  function refreshAllVocabViews() {
    if (typeof renderVocabulary === "function") renderVocabulary();
    if (typeof renderFlashcard === "function") renderFlashcard();
    if (typeof window.renderQuizletAnkiStudio === "function" && typeof state !== "undefined" && state.vocabTab === "study") {
      window.renderQuizletAnkiStudio();
    }
  }

  window.kotobaStudioEval = {
    isKanjiChar,
    hasKanji,
    lookupHanViet,
    normalizeToHiragana,
    normalizeLoose,
    stripViAccents,
    canonicalizeViPhrase,
    extractCoreTokens,
    levenshteinDistance,
    tokenPairMatches,
    evaluateMeaningAnswer,
    detectInputScriptMismatch,
    verifyMeaningsWithAi,
    buildCharDiffHtml,
    speakWithRate,
    predictAnkiIntervals,
    ankiBucket,
    getHanVietDisplay,
    submitAnkiReview,
    toggleVocabStar,
    editVocabHanViet
  };
  window.kotobaLookupHanViet = lookupHanViet;
  window.kotobaNormalizeHiragana = normalizeToHiragana;
  window.kotobaNormalizeHira = normalizeToHiragana;
  window.kotobaEvaluateMeaning = evaluateMeaningAnswer;
  window.kotobaVerifyMeaningWithAi = async (entry, userAns) => {
    const map = await verifyMeaningsWithAi([{
      id: "fq-single",
      japanese: entry?.japanese || "",
      expectedMeaning: entry?.vietnamese || "",
      userAnswer: userAns || ""
    }]);
    return map.get("fq-single") || null;
  };
  window.kotobaSpeakWithRate = speakWithRate;
  window.kotobaPredictAnkiIntervals = predictAnkiIntervals;
  window.kotobaAnkiBucket = ankiBucket;
  window.kotobaSubmitAnkiReview = submitAnkiReview;
  window.kotobaToggleVocabStar = toggleVocabStar;
  window.kotobaEditVocabHanViet = editVocabHanViet;
})();
