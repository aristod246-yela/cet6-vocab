export interface DiffSegment {
  char: string;
  status: 'correct' | 'wrong' | 'missing';
}

/**
 * Normalizes English text for forgiving dictation / cloze comparison
 * (case-insensitive, collapses spaces, trims outer punctuation).
 */
export function normalizeAnswer(input: string): string {
  return input
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .trim();
}

export function isAnswerMatch(userInput: string, expected: string): boolean {
  const normUser = normalizeAnswer(userInput);
  const normExp = normalizeAnswer(expected);
  if (!normUser || !normExp) return false;
  if (normUser === normExp) return true;

  // Allow matching against simplified placeholder phrases like "attribute ... to" -> "attribute to"
  const compactExp = normExp.replace(/\.{3}|…|\bsb\.?\b|\bsth\.?\b/g, ' ').replace(/\s+/g, ' ').trim();
  const compactUser = normUser.replace(/\.{3}|…|\bsb\.?\b|\bsth\.?\b/g, ' ').replace(/\s+/g, ' ').trim();
  return compactExp.length > 0 && compactUser === compactExp;
}

/**
 * Character-level comparison for dictation feedback.
 */
export function diffSpelling(userInput: string, expected: string): DiffSegment[] {
  const a = normalizeAnswer(userInput);
  const b = normalizeAnswer(expected);
  const maxLen = Math.max(a.length, b.length);
  const result: DiffSegment[] = [];

  for (let i = 0; i < maxLen; i++) {
    const chUser = a[i];
    const chExp = b[i];
    if (chUser === undefined && chExp !== undefined) {
      result.push({ char: chExp, status: 'missing' });
    } else if (chExp === undefined && chUser !== undefined) {
      result.push({ char: chUser, status: 'wrong' });
    } else if (chUser === chExp) {
      result.push({ char: chExp, status: 'correct' });
    } else {
      result.push({ char: chUser, status: 'wrong' });
    }
  }
  return result;
}

/**
 * Builds a cloze sentence splitting the example around the clozeTarget.
 */
export function splitClozeSentence(
  example: string,
  clozeTarget: string
): { before: string; target: string; after: string; found: boolean } {
  const cleanTarget = clozeTarget.trim();
  if (!cleanTarget) {
    return { before: example, target: '', after: '', found: false };
  }

  const lowerExample = example.toLowerCase();
  const lowerTarget = cleanTarget.toLowerCase();
  const idx = lowerExample.indexOf(lowerTarget);

  if (idx !== -1) {
    return {
      before: example.slice(0, idx),
      target: example.slice(idx, idx + cleanTarget.length),
      after: example.slice(idx + cleanTarget.length),
      found: true,
    };
  }

  // Fallback: match the first meaningful token of the target
  const firstWord = cleanTarget.split(/\s+/)[0];
  if (firstWord && firstWord.length >= 3) {
    const fallbackIdx = lowerExample.indexOf(firstWord.toLowerCase());
    if (fallbackIdx !== -1) {
      return {
        before: example.slice(0, fallbackIdx),
        target: example.slice(fallbackIdx, fallbackIdx + firstWord.length),
        after: example.slice(fallbackIdx + firstWord.length),
        found: true,
      };
    }
  }

  return { before: example, target: cleanTarget, after: '', found: false };
}

/**
 * Produces a gentle hint (first letter + underscores per word) for Cloze/Dictation.
 */
export function buildMaskedHint(target: string): string {
  return target
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 2) return word[0] + '_'.repeat(Math.max(0, word.length - 1));
      return word[0] + '_'.repeat(word.length - 2) + word[word.length - 1];
    })
    .join(' ');
}
