const minorWords = new Set([
  "a",
  "an",
  "the",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "from",
  "in",
  "nor",
  "of",
  "on",
  "or",
  "per",
  "to",
  "via",
  "vs",
  "with",
])

/** Title-case UI copy while retaining acronyms, identifiers and small words. */
export function toTitleCase(text: string): string {
  const words = [...text.matchAll(/[\p{L}][\p{L}\p{M}'’]*/gu)]
  const first = words[0]?.index
  const last = words.at(-1)?.index

  return text.replace(/\S+/gu, (token, offset: number) => {
    // Keep email addresses, URLs, filenames and codes exactly as supplied.
    if (/@|:\/\/|[\p{L}\d]\.[\p{L}\d]|^[A-Z\d]+(?:[_-][A-Z\d]+)+$/u.test(token))
      return token

    return token.replace(/[\p{L}][\p{L}\p{M}'’]*/gu, (word, index: number) => {
      const position = offset + index
      const startsSegment = /[.!?:]\s*$/u.test(text.slice(0, position))
      if (
        position !== first &&
        position !== last &&
        !startsSegment &&
        minorWords.has(word.toLowerCase())
      )
        return word.toLowerCase()
      return word.charAt(0).toUpperCase() + word.slice(1)
    })
  })
}
