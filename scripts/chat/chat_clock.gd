class_name ChatClock
extends RefCounted
## 本机日期/时间问句。不走联网，也不编。

const WEEKDAY_ZH := ["日", "一", "二", "三", "四", "五", "六"]


static func is_clock_question(text: String) -> bool:
	var t := text.strip_edges()
	if t == "":
		return false
	var lower := t.to_lower()
	if t.find("几点") >= 0 or t.find("几时") >= 0 or t.find("几点钟") >= 0:
		return true
	if t.find("几号") >= 0 or t.find("几月几日") >= 0 or t.find("几月几号") >= 0:
		return true
	if t.find("星期几") >= 0 or t.find("周几") >= 0 or t.find("礼拜几") >= 0:
		return true
	if t.find("什么日子") >= 0 or t.find("哪天") >= 0:
		return true
	if t.find("日期") >= 0 and (t.find("今天") >= 0 or t.find("现在") >= 0 or t.find("当前") >= 0):
		return true
	if t.find("今天是几") >= 0 or t.find("现在几") >= 0:
		return true
	if t.find("现在") >= 0 and t.find("几") >= 0 and (t.find("点") >= 0 or t.find("时") >= 0):
		return true
	for key in ["what time is it", "what's the time", "what date is it", "what day is it"]:
		if lower.find(key) >= 0:
			return true
	return false


static func wants_time(text: String) -> bool:
	var t := text.strip_edges()
	var lower := t.to_lower()
	return t.find("几点") >= 0 or t.find("几时") >= 0 or t.find("几点钟") >= 0 or lower.find("what time") >= 0


static func wants_date(text: String) -> bool:
	var t := text.strip_edges()
	var lower := t.to_lower()
	if wants_time(t) and not (t.find("几号") >= 0 or t.find("几月") >= 0 or t.find("星期") >= 0 or t.find("周几") >= 0 or t.find("日期") >= 0 or t.find("日子") >= 0):
		return false
	if t.find("几号") >= 0 or t.find("几月") >= 0 or t.find("星期") >= 0 or t.find("周几") >= 0 or t.find("礼拜") >= 0:
		return true
	if t.find("日期") >= 0 or t.find("日子") >= 0 or t.find("今天是几") >= 0:
		return true
	return lower.find("what date") >= 0 or lower.find("what day") >= 0


static func answer(text: String) -> String:
	var now := Time.get_datetime_dict_from_system()
	var y := int(now.get("year", 1970))
	var mo := int(now.get("month", 1))
	var d := int(now.get("day", 1))
	var h := int(now.get("hour", 0))
	var mi := int(now.get("minute", 0))
	var wd := int(now.get("weekday", 0))
	if wd < 0 or wd >= WEEKDAY_ZH.size():
		wd = 0
	var weekday: String = WEEKDAY_ZH[wd]
	var date_line := "%d年%d月%d日（星期%s）" % [y, mo, d, weekday]
	var time_line := "%02d:%02d" % [h, mi]
	var parts: PackedStringArray = []
	parts.append("这是按你这台设备上的本地时钟看的，不是我猜的，也没有上网。")
	if wants_date(text):
		parts.append("今天的日期：%s。" % date_line)
	if wants_time(text):
		parts.append("现在大约是：%s。" % time_line)
	if parts.size() == 1:
		parts.append("今天的日期：%s；现在大约是 %s。" % [date_line, time_line])
	return "\n".join(parts)


static func client_context_payload() -> Dictionary:
	var now := Time.get_datetime_dict_from_system()
	var tz: Dictionary = Time.get_time_zone_from_system()
	var bias := int(tz.get("bias", 0))
	var unix := int(Time.get_unix_time_from_system())
	var y := int(now.get("year", 1970))
	var mo := int(now.get("month", 1))
	var d := int(now.get("day", 1))
	var h := int(now.get("hour", 0))
	var mi := int(now.get("minute", 0))
	var se := int(now.get("second", 0))
	return {
		"unix": unix,
		"iso_local": "%04d-%02d-%02dT%02d:%02d:%02d" % [y, mo, d, h, mi, se],
		"offset_minutes": -bias,
		"timezone_name": str(tz.get("name", "")),
	}


static func grounding_line() -> String:
	var now := Time.get_datetime_dict_from_system()
	var wd := int(now.get("weekday", 0))
	if wd < 0 or wd >= WEEKDAY_ZH.size():
		wd = 0
	var line := "%d年%d月%d日（星期%s） %02d:%02d" % [
		int(now.get("year", 1970)),
		int(now.get("month", 1)),
		int(now.get("day", 1)),
		WEEKDAY_ZH[wd],
		int(now.get("hour", 0)),
		int(now.get("minute", 0)),
	]
	return (
		"【当前设备本地时间（事实，不是剧情设定）】%s。"
		+ "玩家问几点、今天几号、星期几时，必须用这一时间作答，不要假装没有钟表、不要让玩家自己去查手机，也不要用天色猜时辰。"
	) % line