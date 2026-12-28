import type { NormalizedEntry, SharedPrefix } from "./types.js";

interface TrieNode {
  children: Map<string, TrieNode>;
  /** How many prompts pass through this node. */
  count: number;
  token: string;
}

const newNode = (token: string): TrieNode => ({ children: new Map(), count: 0, token });

/**
 * Prefix trie over prompt tokens. A node with count >= 2 at depth d means
 * that many requests share the first d tokens, which is exactly what a
 * provider prefix cache can reuse.
 */
export class PrefixTrie {
  private root = newNode("");
  private total = 0;

  insert(tokens: string[]): void {
    let node = this.root;
    this.total += 1;
    for (const token of tokens) {
      let child = node.children.get(token);
      if (!child) {
        child = newNode(token);
        node.children.set(token, child);
      }
      child.count += 1;
      node = child;
    }
  }

  /** Longest prefix of `tokens` already present in the trie. */
  longestMatch(tokens: string[]): number {
    let node = this.root;
    let depth = 0;
    for (const token of tokens) {
      const child = node.children.get(token);
      if (!child) break;
      node = child;
      depth += 1;
    }
    return depth;
  }

  get size(): number {
    return this.total;
  }

  /**
   * Deepest shared prefixes: for each branch, the longest run shared by at
   * least `minSharing` requests, sorted by tokens saved (depth x sharing).
   */
  sharedPrefixes(minSharing = 2, limit = 10): SharedPrefix[] {
    const results: SharedPrefix[] = [];
    const walk = (node: TrieNode, path: string[]) => {
      const sharingChildren = [...node.children.values()].filter((c) => c.count >= minSharing);
      if (node !== this.root && node.count >= minSharing && sharingChildren.length !== 1) {
        results.push({
          depthTokens: path.length,
          requestsSharing: node.count,
          preview: path.slice(0, 12).join(" "),
        });
      }
      for (const child of node.children.values()) {
        if (child.count >= minSharing) walk(child, [...path, child.token]);
      }
    };
    walk(this.root, []);
    return results
      .sort((a, b) => b.depthTokens * b.requestsSharing - a.depthTokens * a.requestsSharing)
      .slice(0, limit);
  }
}

export function buildTrie(entries: NormalizedEntry[]): PrefixTrie {
  const trie = new PrefixTrie();
  for (const entry of entries) trie.insert(entry.tokens);
  return trie;
}
