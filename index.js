import { randomBytes } from 'node:crypto';
import path from 'node:path';
export const inject = ['connection', 'subprocess', 'webServer'];
const route = '/dsh-restart';
export function desktopExecutable(runtime = process) {
  if (runtime.platform !== 'win32') return null;
  const executable = runtime.execPath;
  if (!executable || !path.win32.isAbsolute(executable) || !/\.exe$/i.test(executable)) return null;
  if (/^(?:node|nodejs|pwsh|powershell)\.exe$/i.test(path.win32.basename(executable))) return null;
  const desktopHost = /(?:^|[\\/])node_modules[\\/]@deepseek-ai[\\/]dsh-desktop-host[\\/]lib[\\/]index\.js$/i;
  return runtime.argv.some(arg => desktopHost.test(arg)) ? executable : null;
}
export function apply(ctx) {
  const token = randomBytes(32).toString('hex');
  let pending = false;
  ctx.effect(() => ctx.connection.rpc.handle(route, async (endpoint, payload, signal, peer) => {
    const fail = (code, message) => ({ ok: false, error: { code, message, details: {} } });
    if (peer?.principal?.kind !== 'owner') return fail('FORBIDDEN', 'Owner access required');
    const executable = desktopExecutable();
    if (!executable) return fail('UNSUPPORTED_PLATFORM', 'Only the Windows desktop app can be restarted');
    if (endpoint === 'status') {
      if (payload !== undefined && payload !== null) return fail('BAD_REQUEST', 'No parameters accepted');
      return { ok: true, value: { token } };
    }
    if (endpoint !== 'restart') return fail('BAD_REQUEST', 'Unknown restart operation');
    if (!payload || typeof payload !== 'object' || payload.token !== token) return fail('BAD_REQUEST', 'Invalid confirmation');
    if (Object.keys(payload).some(key => key !== 'token')) return fail('BAD_REQUEST', 'No parameters accepted');
    if (pending) return fail('RESTART_PENDING', 'A restart was already accepted');
    pending = true;
    try {
      const quote = value => "'" + value.replaceAll("'", "''") + "'";
      // The helper discovers the main application only along the current Host ancestor chain.
      const helper = `$ErrorActionPreference='Stop'; $targetPath=${quote(executable)}; $current=${process.pid}; $target=$null; for($i=0;$i -lt 16 -and $current -gt 0;$i++){ $row=Get-CimInstance Win32_Process -Filter ('ProcessId='+$current); if(!$row){break}; if($row.ExecutablePath -eq $targetPath -and $row.CommandLine -notmatch '--type=|ELECTRON_RUN_AS_NODE|lib[/\\\\]cli'){ $candidate=Get-Process -Id $current -ErrorAction SilentlyContinue; if($candidate.MainWindowHandle -ne 0){$target=$candidate;break} }; $current=$row.ParentProcessId }; if(!$target){throw 'Cannot identify current desktop main process'}; $started=$target.StartTime; Start-Sleep -Seconds 3; $target.Refresh(); if($target.HasExited){exit}; $check=Get-Process -Id $target.Id -ErrorAction Stop; if($check.StartTime -ne $started -or $check.Path -ne $targetPath){throw 'Desktop process identity changed'}; if(!$target.CloseMainWindow()){throw 'Desktop rejected close request'}; if(!$target.WaitForExit(8000)){ $check=Get-Process -Id $target.Id -ErrorAction Stop; if($check.StartTime -ne $started -or $check.Path -ne $targetPath){throw 'Desktop process identity changed'}; Stop-Process -Id $target.Id -Force; $target.WaitForExit()}; Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue; Start-Process -FilePath $targetPath`;
      const encoded = Buffer.from(helper, 'utf16le').toString('base64');
      // Win32_Process.Create starts the helper outside the managed Host process tree.
      const launch = `$r=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${encoded}'}; if($r.ReturnValue -ne 0){throw ('Helper creation failed '+$r.ReturnValue)}`;
      const handle = ctx.subprocess.spawn({ argv: ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', launch], cwd: path.dirname(executable), stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 4096 } }, graceMs: 1000 });
      const result = await handle.done;
      if (result.exitCode !== 0) throw new Error(handle.collected.stderr?.readFrom(0).text || 'Cannot start the restart helper');
      return { ok: true, value: { accepted: true } };
    } catch (error) { pending = false; return fail('RESTART_FAILED', String(error.message || error)); }
  }));
}
