import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mergeState } from "./merge.js";

/**
 * Commit the profile state and push; throws when the push fails (callers then do nothing irreversible).
 * A conflicting push from another workflow is merged file by file (merge.ts); `derived` then rewrites files that
 * are built from the jobs (queue.json) so they match the merged state.
 */
/** Bring the checkout up to date before reading the state (another workflow may have pushed since checkout). */
export function gitPull(root: string): void {
  try {
    execFileSync("git", ["-c", "user.name=daily-sync", "-c", "user.email=daily-sync@users.noreply.github.com", "-c", "merge.directoryRenames=false", "pull", "-q", "--rebase", "--autostash"], { cwd: root, stdio: "pipe" });
  } catch {
    try { execFileSync("git", ["rebase", "--abort"], { cwd: root, stdio: "pipe" }); } catch { /* none */ }
  }
}

export function gitPersist(root: string, derived?: () => void) {
  // identity on every call: a pull with --autostash commits a stash too
  // merge.directoryRenames=false: a run moves the inbox files it handled to inbox/done; git took that for "the
  // folder was renamed" and moved a send that arrived during the run to done as well, unhandled (2026-12-24: two
  // sent applications stayed "waiting")
  const id = ["-c", "user.name=daily-sync", "-c", "user.email=daily-sync@users.noreply.github.com", "-c", "core.editor=true", "-c", "merge.directoryRenames=false"];
  const git = (...a: string[]) => execFileSync("git", [...id, ...a], { cwd: root, stdio: "pipe", env: { ...process.env, GIT_EDITOR: "true" } }).toString();
  const commit = (why: string) => {
    git("add", "profile");
    if (!git("status", "--porcelain", "profile").trim()) return false;
    git("commit", "-q", "-m", `state: ${why}`);
    return true;
  };
  /** Resolve every conflicted file of the commit being replayed; false when something else went wrong. */
  const resolve = (): boolean => {
    for (let step = 0; step < 50; step++) {
      const files = git("diff", "--name-only", "--diff-filter=U").split("\n").filter(Boolean);
      if (!files.length) {
        // nothing left to resolve: the replayed commit became empty (the other side had the same change)
        if (!existsSync(join(root, ".git", "rebase-merge")) && !existsSync(join(root, ".git", "rebase-apply"))) return true;
        try { git("rebase", "--skip"); } catch { /* next commit conflicts: loop */ }
        continue;
      }
      for (const f of files) {
        // during a rebase stage 2 is the pushed side (upstream), stage 3 is this run's commit
        const show = (n: number) => { try { return git("show", `:${n}:${f}`); } catch { return ""; } };
        const up = show(2), ours = show(3);
        if (!ours) git("rm", "-q", "--cached", f);
        else if (/\.(pdf|png|jpe?g|gif|zip)$/i.test(f)) {
          // a file that is not text is taken whole from this run, byte for byte (read as text and written back, a
          // resume PDF came out with broken characters and a broken table)
          git("checkout", "--theirs", "--", f);
          git("add", f);
        } else {
          writeFileSync(join(root, f), up ? mergeState(f, up, ours) : ours);
          git("add", f);
        }
      }
      try {
        git("rebase", "--continue");
        return true;
      } catch {
        /* the next commit conflicts too: loop */
      }
    }
    return false;
  };
  return async (why: string): Promise<void> => {
    if (!commit(why)) return;
    for (let i = 0; i < 3; i++) {
      try {
        try {
          git("pull", "-q", "--rebase", "--autostash");
        } catch (e) {
          if (!resolve()) throw e;
          if (derived) {
            derived();
            commit(`${why} (merged)`);
          }
        }
        git("push", "-q");
        return;
      } catch (e) {
        try { git("rebase", "--abort"); } catch { /* no rebase in progress */ }
        if (i === 2) throw new Error(`state push failed: ${String((e as { stderr?: Buffer }).stderr ?? (e as Error).message).trim().slice(0, 300)}`);
      }
    }
  };
}

