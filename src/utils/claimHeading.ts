/**
 * A deliberately conservative recognizer for list-introducing labels.
 * A terminal colon alone does not establish that a line is a heading:
 * e.g. "Workers Free: 100,000 requests/day" and "There are 3 risks:"
 * carry assertions that must keep their evidence and verification status.
 * Unknown forms are retained as candidates rather than silently discarded.
 */
export function isClaimIntroHeading(value: string): boolean {
  const text = value.trim()
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/^__|__$/g, '')
    .trim();
  if (!/[:：]$/.test(text)) return false;
  const label = text.slice(0, -1).replace(/(?:\*\*|__)$/, '').trim();
  return /^(?:ความเสี่ยง|ผลกระทบ|ปัญหา|ปัจจัย|ข้อจำกัด|ข้อควรระวัง|ข้อควรพิจารณา|ประเด็น|ประเด็นสำคัญ|ข้อสังเกต|ทางเลือก|ข้อเสนอแนะ|แนวทาง|ขั้นตอน|ตัวอย่าง|ข้อเท็จจริง|หลักฐาน|แหล่งอ้างอิง)(?:ที่(?:อาจเกิดขึ้น|ต้องพิจารณา|ควรพิจารณา|ควรระวัง|พบ|เกี่ยวข้อง))?$/u.test(label)
    || /^(?:(?:potential|possible|key)\s+)?(?:risks?|impacts?|issues?|constraints?|considerations?|alternatives?|recommendations?|steps?|examples?|evidence|sources?|references?)$/i.test(label);
}
