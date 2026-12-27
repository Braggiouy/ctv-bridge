/** The author's site and where CTV Bridge lives on GitHub, for the main process and the renderer. */
export const AUTHOR = "braggio.dev";
export const AUTHOR_URL = "https://braggio.dev";
export const REPO_URL = "https://github.com/Braggiouy/ctv-bridge";
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new/choose`;
export const releaseUrl = (version: string) =>
  `${REPO_URL}/releases/tag/v${version}`;
