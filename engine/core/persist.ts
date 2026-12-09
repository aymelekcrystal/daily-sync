import { execFileSync } from "node:child_process";

/** Commit the profile state and push; throws when the push fails (callers then do nothing irreversible). */
export function gitPersist(root: string) {
  return async (why: string): Promise<void> => {
    // identity on every call: a pull with --autostash commits a stash too
    const id = ["-c", "user.name=daily-sync", "-c", "user.email=daily-sync@users.noreply.github.com"];
    const git = (...a: string[]) => execFileSync("git", [...id, ...a], { cwd: root, stdio: "pipe" }).toString();
    git("add", "profile");
    if (!git("status", "--porcelain", "profile").trim()) return;
    git("commit", "-q", "-m", `state: ${why}`);
    for (let i = 0; i < 3; i++) {
      try {
        git("pull", "-q", "--rebase", "--autostash");
        git("push", "-q");
        return;
      } catch (e) {
        try { git("rebase", "--abort"); } catch { /* no rebase in progress */ }
        if (i === 2) throw new Error(`state push failed: ${String((e as { stderr?: Buffer }).stderr ?? (e as Error).message).trim().slice(0, 300)}`);
      }
    }
  };
}
