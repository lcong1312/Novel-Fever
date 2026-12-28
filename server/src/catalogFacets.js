import {readFile} from 'node:fs/promises';

const tags = JSON.parse(
  await readFile(new URL('./taxonomy.json', import.meta.url), 'utf8'),
);
const genres = {
  2: 'Tiên Hiệp',
  3: 'Huyền Huyễn',
  4: 'Khoa Huyễn',
  5: 'Võng Du',
  6: 'Đô Thị',
  7: 'Đồng Nhân',
  8: 'Dã Sử',
  9: 'Cạnh Kỹ',
  10: 'Hiện Đại Ngôn Tình',
  11: 'Huyền Nghi',
  12: 'Kiếm Hiệp',
  13: 'Huyền Huyễn Ngôn Tình',
  14: 'Tiên Hiệp Kỳ Duyên',
  15: 'Cổ Đại Ngôn Tình',
  16: 'Huyền Nghi Thần Quái',
  17: 'Khoa Huyễn Không Gian',
  18: 'Lãng Mạn Thanh Xuân',
  20: 'Kỳ Ảo',
  22: 'Light Novel',
};
// EPUB subjects and crawler labels use different capitalization. Match the
// catalog spelling so a filtered genre or tag retains its numeric ID.
const catalogLabels = new Map(
  [...Object.values(genres), ...Object.values(tags)].map(name => [name.toLowerCase(), name]),
);
export const labelsOf = row =>
  (row.genres || '')
    .split(/[,;|]/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(name => catalogLabels.get(name.toLowerCase()) || name);
export const genreName = value => genres[value] || value;
export const tagName = value => tags[value] || value;
export const genreId = name =>
  Object.keys(genres).find(key => genres[key] === name) || name;
export const tagId = name =>
  Object.keys(tags).find(key => tags[key] === name) || name;
const group = new Map(
  Object.entries(tags).map(([id, name]) => [
    name,
    +id <= 10 ? 'character' : +id < 57 ? 'world' : 'school',
  ]),
);
for (const name of ['Cổ Đại', 'Hiện Đại', 'Dị Giới', 'Mạt Thế'])
  group.set(name, 'world');
export const kindOf = row =>
  labelsOf(row).includes('Sáng tác')
    ? 'Sáng tác'
    : row.translated_pct > 0 || labelsOf(row).includes('Chuyển ngữ')
    ? 'Chuyển ngữ'
    : 'Chưa phân loại';
export const genderOf = row =>
  labelsOf(row).find(name => ['Truyện nam', 'Truyện nữ'].includes(name)) ||
  'Chưa phân loại';

export function catalogFacets(rows) {
  const sets = Object.fromEntries(
    ['kind', 'gender', 'status', 'genre', 'character', 'world', 'school'].map(
      k => [k, new Set()],
    ),
  );
  for (const row of rows) {
    sets.kind.add(kindOf(row));
    sets.gender.add(genderOf(row));
    sets.status.add(row.status || 'Chưa phân loại');
    for (const label of labelsOf(row)) {
      if (
        !['Truyện nam', 'Truyện nữ', 'Chuyển ngữ', 'Sáng tác'].includes(label)
      )
        sets[group.get(label) || 'genre'].add(label);
    }
  }
  return Object.fromEntries(
    Object.entries(sets).map(([k, set]) => [
      k,
      [...set].sort((a, b) => a.localeCompare(b, 'vi')),
    ]),
  );
}

// Bind each label separately and compare complete tokens across all crawler delimiters.
const tokens =
  "REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(n.genres,''),';',','),'|',','),', ',','),' ,',',')";
export const hasLabel = 'FIND_IN_SET(?, ' + tokens + ') > 0';
export const kindSql =
  "CASE WHEN FIND_IN_SET('Sáng tác', " +
  tokens +
  ") THEN 'Sáng tác' WHEN n.translated_pct>0 OR FIND_IN_SET('Chuyển ngữ', " +
  tokens +
  ") THEN 'Chuyển ngữ' ELSE 'Chưa phân loại' END";
export const genderSql =
  "CASE WHEN FIND_IN_SET('Truyện nam', " +
  tokens +
  ") THEN 'Truyện nam' WHEN FIND_IN_SET('Truyện nữ', " +
  tokens +
  ") THEN 'Truyện nữ' ELSE 'Chưa phân loại' END";
