import axios from 'axios';

/**
 * Parses a GitHub PR URL and fetches the raw diff text.
 * Handles fallbacks if the input is already a raw diff.
 * @param {string} input - PR URL or raw diff text
 * @returns {Promise<string>} - The raw diff content
 */
export async function getDiff(input: string): Promise<string> {
  if (!input) {
    throw new Error('Input is empty');
  }

  const trimmed = input.trim();

  // If the input starts with git diff markers, treat it as a raw diff input directly
  if (trimmed.startsWith('diff --git') || trimmed.startsWith('Index:') || trimmed.includes('@@ -')) {
    console.log('[GitHub Service] Input detected as raw git diff text.');
    return trimmed;
  }

  // Parse GitHub PR URL
  const githubPrRegex = /^https?:\/\/(www\.)?github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/i;
  const match = trimmed.match(githubPrRegex);

  if (!match) {
    throw new Error('Invalid GitHub Pull Request URL. Must be in the format: https://github.com/owner/repo/pull/number');
  }

  const owner = match[2];
  const repo = match[3];
  const prNumber = match[4];

  // Construct the raw diff URL
  const diffUrl = `https://github.com/${owner}/${repo}/pull/${prNumber}.diff`;
  console.log(`[GitHub Service] Fetching raw diff from: ${diffUrl}`);

  try {
    const response = await axios.get(diffUrl, {
      headers: {
        'Accept': 'text/plain',
        'User-Agent': 'CollabShield-Agent'
      },
      timeout: 10000 // 10s timeout
    });

    if (!response.data || typeof response.data !== 'string') {
      throw new Error('Received empty or invalid response data from GitHub.');
    }

    return response.data;
  } catch (err: any) {
    console.error('[GitHub Service] Failed to fetch diff:', err.message);
    throw new Error(`Failed to fetch PR diff from GitHub: ${err.message}. Ensure the repository and Pull Request are public.`);
  }
}
