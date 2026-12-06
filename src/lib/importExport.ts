import type { BackupPayload, EntryCategory, VocabEntry } from '../types';

const VALID_CATEGORIES = new Set<EntryCategory>(['word', 'polysemy', 'phrase', 'writing']);

function normalizeCategory(raw?: string, term = ''): EntryCategory {
  const val = (raw ?? '').trim().toLowerCase();
  if (VALID_CATEGORIES.has(val as EntryCategory)) return val as EntryCategory;
  if (val.includes('熟词') || val.includes('僻义') || val.includes('poly')) return 'polysemy';
  if (val.includes('短语') || val.includes('搭配') || val.includes('phrase')) return 'phrase';
  if (val.includes('写作') || val.includes('翻译') || val.includes('writing')) return 'writing';
  if (val.includes('词') || val.includes('word')) return 'word';
  return term.trim().includes(' ') ? 'phrase' : 'word';
}

function makeCustomId(term: string, index: number): string {
  const slug = term
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  return `custom-${slug || 'item'}-${Date.now().toString(36)}-${index}`;
}

/**
 * Parses RFC-4180-like CSV / TSV rows with quoted field support.
 */
export function parseDelimitedRows(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!cleanText) return [];

  // Auto-detect delimiter from first non-empty line
  const firstLine = cleanText.split('\n')[0] ?? '';
  const delimiter = firstLine.includes('\t') ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) {
          rows.push(row);
        }
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

/**
 * Imports vocabulary entries from JSON array, CSV/TSV (with or without headers),
 * or quick line format: `term | meaning | example` / `term, meaning`.
 */
export function parseImportedEntries(rawText: string): { entries: VocabEntry[]; errors: string[] } {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  const errors: string[] = [];
  if (!trimmed) {
    return { entries: [], errors: ['导入内容为空'] };
  }

  const now = Date.now();

  // 1) JSON array or object with entries/customEntries
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.entries)
          ? parsed.entries
          : Array.isArray(parsed.customEntries)
            ? parsed.customEntries
            : null;

      if (!list) {
        return { entries: [], errors: ['JSON 格式需为词条数组，或包含 entries 字段的对象'] };
      }

      const entries: VocabEntry[] = [];
      list.forEach((item: Record<string, unknown>, idx: number) => {
        const term = String(item.term ?? item.word ?? '').trim();
        const meaning = String(item.meaning ?? item.definition ?? item.cn ?? '').trim();
        if (!term || !meaning) {
          errors.push(`第 ${idx + 1} 条缺少词条(term)或释义(meaning)，已跳过`);
          return;
        }
        const example = String(item.example ?? item.sentence ?? '').trim();
        entries.push({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : makeCustomId(term, idx),
          term,
          category: normalizeCategory(String(item.category ?? item.type ?? ''), term),
          phonetic: String(item.phonetic ?? item.ipa ?? '').trim(),
          pos: String(item.pos ?? (term.includes(' ') ? 'phr.' : 'n./v.')).trim(),
          meaning,
          commonMeaning: item.commonMeaning ? String(item.commonMeaning).trim() : undefined,
          example: example || `We should master the usage of ${term} in CET-6 reading.`,
          exampleCn: String(item.exampleCn ?? item.translation ?? '在六级阅读中我们应当掌握该表达的用法。').trim(),
          clozeTarget: String(item.clozeTarget ?? term).trim(),
          tips: item.tips ? String(item.tips).trim() : undefined,
          tags: Array.isArray(item.tags)
            ? item.tags.map((t) => String(t).trim()).filter(Boolean)
            : ['自定义'],
          frequency: ([1, 2, 3].includes(Number(item.frequency)) ? Number(item.frequency) : 2) as 1 | 2 | 3,
          isCustom: true,
          createdAt: now + idx,
        });
      });

      return { entries, errors };
    } catch {
      return { entries: [], errors: ['JSON 解析失败，请检查括号与引号是否完整'] };
    }
  }

  // 2) Pipe-delimited quick paste (e.g. "alleviate | 缓解，减轻 | Policies help alleviate poverty.")
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length > 0 && lines[0].includes('|')) {
    const entries: VocabEntry[] = [];
    lines.forEach((line, idx) => {
      const parts = line.split('|').map((p) => p.trim());
      const [term, meaning, example, exampleCn, categoryRaw, tips] = parts;
      if (!term || !meaning) {
        errors.push(`第 ${idx + 1} 行缺少词条或中文释义`);
        return;
      }
      entries.push({
        id: makeCustomId(term, idx),
        term,
        category: normalizeCategory(categoryRaw, term),
        phonetic: '',
        pos: term.includes(' ') ? 'phr.' : 'n./v.',
        meaning,
        example: example || `It is essential to understand "${term}" in context.`,
        exampleCn: exampleCn || `在语境中理解“${term}”非常关键。`,
        clozeTarget: term,
        tips: tips || undefined,
        tags: ['自定义'],
        frequency: 2,
        isCustom: true,
        createdAt: now + idx,
      });
    });
    return { entries, errors };
  }

  // 3) CSV / TSV parsing
  const rows = parseDelimitedRows(trimmed);
  if (rows.length === 0) {
    return { entries: [], errors: ['未解析到有效数据行'] };
  }

  const firstRowLower = rows[0].map((c) => c.toLowerCase());
  const hasHeader =
    firstRowLower.includes('term') ||
    firstRowLower.includes('word') ||
    firstRowLower.includes('单词') ||
    firstRowLower.includes('词条');

  const headerMap: Record<string, number> = {};
  if (hasHeader) {
    firstRowLower.forEach((col, i) => {
      headerMap[col] = i;
    });
  }

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const pick = (row: string[], keys: string[], fallbackIndex: number): string => {
    if (hasHeader) {
      for (const k of keys) {
        if (headerMap[k] !== undefined) return (row[headerMap[k]] ?? '').trim();
      }
      return '';
    }
    return (row[fallbackIndex] ?? '').trim();
  };

  const entries: VocabEntry[] = [];
  dataRows.forEach((row, idx) => {
    const term = pick(row, ['term', 'word', '单词', '词条', '短语'], 0);
    const meaning = pick(row, ['meaning', 'definition', 'cn', '释义', '中文'], 1);
    if (!term || !meaning) {
      errors.push(`第 ${idx + (hasHeader ? 2 : 1)} 行缺少词条或释义，已跳过`);
      return;
    }
    const categoryRaw = pick(row, ['category', 'type', '分类'], 2);
    const phonetic = pick(row, ['phonetic', 'ipa', '音标'], 3);
    const pos = pick(row, ['pos', '词性'], 4) || (term.includes(' ') ? 'phr.' : 'n./v.');
    const example =
      pick(row, ['example', 'sentence', '例句'], 5) ||
      `Understanding "${term}" helps boost your CET-6 score.`;
    const exampleCn =
      pick(row, ['examplecn', 'translation', '例句翻译', '译文'], 6) ||
      `掌握“${term}”有助于提升你的六级成绩。`;
    const tips = pick(row, ['tips', 'note', '助记', '备注'], 7) || undefined;
    const clozeTarget = pick(row, ['clozetarget', 'cloze', '挖空'], 8) || term;

    entries.push({
      id: makeCustomId(term, idx),
      term,
      category: normalizeCategory(categoryRaw, term),
      phonetic,
      pos,
      meaning,
      example,
      exampleCn,
      clozeTarget,
      tips,
      tags: ['自定义'],
      frequency: 2,
      isCustom: true,
      createdAt: now + idx,
    });
  });

  return { entries, errors };
}

export function generateCsvTemplate(): string {
  const header = 'term,meaning,category,phonetic,pos,example,exampleCn,tips';
  const sample1 =
    '"alleviate","缓解，减轻","word","/əˈliːvieɪt/","v.","Targeted subsidies can help alleviate the financial burden on young families.","精准补贴有助于减轻年轻家庭的经济负担。","词根 levi- 表示轻（如 elevator），减轻负担"';
  const sample2 =
    '"account for","占（比例）；解释说明","phrase","","v. phr.","Renewable energy now accounts for over thirty percent of total electricity output.","可再生能源目前已占总发电量的30%以上。","六级图表作文与阅读超高频短语"';
  return `${header}\n${sample1}\n${sample2}\n`;
}

export function validateBackupPayload(data: unknown): data is BackupPayload {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  return (
    obj.app === 'cet6-vocab-studio' &&
    obj.version === 1 &&
    Array.isArray(obj.customEntries) &&
    Array.isArray(obj.progress) &&
    Array.isArray(obj.logs) &&
    typeof obj.settings === 'object' &&
    obj.settings !== null
  );
}

export function downloadTextFile(filename: string, content: string, mimeType = 'application/json'): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
