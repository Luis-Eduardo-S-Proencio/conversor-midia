param([int]$Raiz, [int]$LimiteMB = 0, [int]$Cpu = 0, [string]$Saida)
Add-Type -TypeDefinition @'
using System; using System.IO; using System.Runtime.InteropServices; using System.Threading;
public static class Vigia {
  [DllImport("kernel32")] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32", SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  [DllImport("kernel32", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr j, int c, IntPtr i, int l);
  [DllImport("kernel32")] static extern bool QueryInformationJobObject(IntPtr j, int c, IntPtr i, int l, IntPtr r);
  [DllImport("kernel32", SetLastError=true)] static extern IntPtr OpenProcess(uint a, bool h, int id);
  [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
  [DllImport("psapi")] static extern bool GetProcessMemoryInfo(IntPtr p, IntPtr c, int l);
  [StructLayout(LayoutKind.Sequential)] struct Ext { public long a, b; public uint Flags; public UIntPtr min, max; public uint act; public UIntPtr aff; public uint pri, sch; public ulong i1, i2, i3, i4, i5, i6; public UIntPtr ProcLimit, JobLimit, PeakProc, PeakJob; }
  public static void Run(int[] ids, int mb, int cpu, string file) {
    IntPtr job = CreateJobObject(IntPtr.Zero, null); int n = Marshal.SizeOf(typeof(Ext)); IntPtr m = Marshal.AllocHGlobal(n);
    if (mb > 0) { Ext e = new Ext(); e.Flags = 0x200; e.JobLimit = (UIntPtr)((ulong)mb * 1048576UL); Marshal.StructureToPtr(e, m, false); if (!SetInformationJobObject(job, 9, m, n)) Console.WriteLine("falha limite " + Marshal.GetLastWin32Error()); }
    if (cpu > 0) { IntPtr r = Marshal.AllocHGlobal(8); Marshal.WriteInt32(r, 0, 5); Marshal.WriteInt32(r, 4, cpu); if (!SetInformationJobObject(job, 15, r, 8)) Console.WriteLine("falha cpu " + Marshal.GetLastWin32Error()); }
    foreach (int id in ids) { IntPtr p = OpenProcess(0x1F0FFF, false, id); if (p == IntPtr.Zero) continue; if (!AssignProcessToJobObject(job, p)) Console.WriteLine("falha " + id + " " + Marshal.GetLastWin32Error()); CloseHandle(p); }
    IntPtr list = Marshal.AllocHGlobal(8 + 8 * 256), c = Marshal.AllocHGlobal(80); DateTime zero = new DateTime(1970, 1, 1);
    using (StreamWriter w = new StreamWriter(new FileStream(file, FileMode.Create, FileAccess.Write, FileShare.ReadWrite))) { w.AutoFlush = true; w.WriteLine("pronto"); while (true) {
      if (!QueryInformationJobObject(job, 3, list, 8 + 8 * 256, IntPtr.Zero)) break; int count = Marshal.ReadInt32(list, 4); if (count == 0) break; long total = 0;
      for (int k = 0; k < count; k++) { IntPtr p = OpenProcess(0x1000, false, (int)Marshal.ReadInt64(list, 8 + 8 * k)); if (p == IntPtr.Zero) continue; Marshal.WriteInt32(c, 80); if (GetProcessMemoryInfo(p, c, 80)) total += Marshal.ReadInt64(c, 72); CloseHandle(p); }
      QueryInformationJobObject(job, 9, m, n, IntPtr.Zero); Ext q = (Ext)Marshal.PtrToStructure(m, typeof(Ext));
      w.WriteLine((long)(DateTime.UtcNow - zero).TotalMilliseconds + "," + total / 1048576 + "," + (ulong)q.PeakJob / 1048576UL + "," + count); Thread.Sleep(15); } }
  } }
'@
$todos = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
$ids = @($Raiz); $i = 0; while ($i -lt $ids.Count) { $pai = $ids[$i]; $ids += @($todos | Where-Object { $_.ParentProcessId -eq $pai } | ForEach-Object { [int]$_.ProcessId }); $i++ }
[Vigia]::Run([int[]]$ids, $LimiteMB, $Cpu, $Saida)
