<#
  TaxCLI computer-control MCP server (stdio, JSON-RPC 2.0).
  Every action is authorized by the running TaxCLI app over a named pipe before it
  executes: TaxCLI enforces the enabled capabilities, the kill switch, rate limits,
  the sensitive-app blocklist and per-action approval, and writes the audit log.
  If TaxCLI is not reachable, every action is denied.
#>
param(
  [Parameter(Mandatory = $true)][string]$Pipe,
  [Parameter(Mandatory = $true)][string]$Token,
  [string]$Capabilities = "screen"
)

$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$stdout = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$stdout.AutoFlush = $true
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$caps = @($Capabilities -split "," | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ })

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class TaxCliInput {
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION u; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int max);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

  const uint INPUT_MOUSE = 0, INPUT_KEYBOARD = 1;
  const uint KEYEVENTF_KEYUP = 0x2, KEYEVENTF_UNICODE = 0x4, KEYEVENTF_EXTENDEDKEY = 0x1;

  static void Send(INPUT[] inputs) { SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT))); }

  public static void Mouse(uint flags, uint data) {
    var input = new INPUT { type = INPUT_MOUSE };
    input.u.mi = new MOUSEINPUT { dwFlags = flags, mouseData = data };
    Send(new[] { input });
  }

  public static void Key(ushort vk, bool up, bool extended) {
    var input = new INPUT { type = INPUT_KEYBOARD };
    input.u.ki = new KEYBDINPUT { wVk = vk, dwFlags = (up ? KEYEVENTF_KEYUP : 0) | (extended ? KEYEVENTF_EXTENDEDKEY : 0) };
    Send(new[] { input });
  }

  public static void Text(string text) {
    var list = new List<INPUT>();
    foreach (char c in text) {
      var down = new INPUT { type = INPUT_KEYBOARD }; down.u.ki = new KEYBDINPUT { wScan = c, dwFlags = KEYEVENTF_UNICODE };
      var up = new INPUT { type = INPUT_KEYBOARD }; up.u.ki = new KEYBDINPUT { wScan = c, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP };
      list.Add(down); list.Add(up);
    }
    if (list.Count > 0) Send(list.ToArray());
  }

  public static string Title(IntPtr hWnd) {
    int length = GetWindowTextLength(hWnd);
    if (length <= 0) return "";
    var builder = new StringBuilder(length + 1);
    GetWindowText(hWnd, builder, builder.Capacity);
    return builder.ToString();
  }

  public static List<IntPtr> Windows() {
    var result = new List<IntPtr>();
    EnumWindows((hWnd, l) => { if (IsWindowVisible(hWnd) && GetWindowTextLength(hWnd) > 0) result.Add(hWnd); return true; }, IntPtr.Zero);
    return result;
  }
}
"@

[void][TaxCliInput]::SetProcessDPIAware()
$script:imageScale = 1.0
$script:origin = [System.Windows.Forms.SystemInformation]::VirtualScreen.Location

function Write-Message($object) {
  $stdout.WriteLine(($object | ConvertTo-Json -Depth 12 -Compress))
}

function Foreground-Info {
  $hwnd = [TaxCliInput]::GetForegroundWindow()
  $procId = [uint32]0
  [void][TaxCliInput]::GetWindowThreadProcessId($hwnd, [ref]$procId)
  $name = ""
  try { $name = (Get-Process -Id $procId -ErrorAction Stop).ProcessName } catch {}
  return @{ title = [TaxCliInput]::Title($hwnd); process = $name; pid = [int]$procId; hwnd = $hwnd.ToInt64() }
}

function Restore-Foreground($info) {
  # The approval popup takes focus; put the window the agent was working in back in front.
  if (-not $info -or -not $info.hwnd) { return }
  $target = [IntPtr]::new([int64]$info.hwnd)
  if ([TaxCliInput]::GetForegroundWindow() -eq $target -or -not [TaxCliInput]::IsWindowVisible($target)) { return }
  [TaxCliInput]::Key(0x12, $false, $false); [TaxCliInput]::Key(0x12, $true, $false)
  [void][TaxCliInput]::SetForegroundWindow($target)
  Start-Sleep -Milliseconds 120
}

function Request-Authorization($tool, $summary) {
  $client = New-Object System.IO.Pipes.NamedPipeClientStream(".", $Pipe, [System.IO.Pipes.PipeDirection]::InOut)
  try {
    $client.Connect(3000)
    $writer = New-Object System.IO.StreamWriter($client, $utf8)
    $reader = New-Object System.IO.StreamReader($client, $utf8)
    $writer.AutoFlush = $true
    $foreground = Foreground-Info
    $request = @{ token = $Token; tool = $tool; summary = $summary; foreground = $foreground } | ConvertTo-Json -Depth 6 -Compress
    $writer.WriteLine($request)
    $line = $reader.ReadLine()
    if (-not $line) { return @{ allow = $false; reason = "TaxCLI yanıt vermedi." } }
    $decision = $line | ConvertFrom-Json
    if ($decision.allow -and $tool -notin @("screenshot", "screen_info", "list_windows", "wait", "focus_window", "open_url", "launch_app", "clipboard_get", "clipboard_set")) { Restore-Foreground $foreground }
    return $decision
  } catch {
    return @{ allow = $false; reason = "TaxCLI bilgisayar kontrolü aracısına ulaşılamadı; eylem reddedildi." }
  } finally {
    $client.Dispose()
  }
}

function To-Screen($x, $y) {
  $sx = [int][Math]::Round([double]$x * $script:imageScale) + $script:origin.X
  $sy = [int][Math]::Round([double]$y * $script:imageScale) + $script:origin.Y
  return @($sx, $sy)
}

$VK = @{
  ctrl = 0x11; control = 0x11; alt = 0x12; shift = 0x10; win = 0x5B; windows = 0x5B; enter = 0x0D; return = 0x0D; tab = 0x09
  esc = 0x1B; escape = 0x1B; backspace = 0x08; delete = 0x2E; del = 0x2E; insert = 0x2D; home = 0x24; end = 0x23
  pageup = 0x21; pagedown = 0x22; up = 0x26; down = 0x28; left = 0x25; right = 0x27; space = 0x20; capslock = 0x14
  printscreen = 0x2C; menu = 0x5D
}
$Extended = @(0x2E, 0x2D, 0x24, 0x23, 0x21, 0x22, 0x26, 0x28, 0x25, 0x27, 0x5B, 0x5D)

function Resolve-Key([string]$name) {
  $key = $name.Trim().ToLowerInvariant()
  if ($VK.ContainsKey($key)) { return [int]$VK[$key] }
  if ($key -match '^f([1-9]|1[0-2])$') { return 0x6F + [int]$Matches[1] }
  if ($key.Length -eq 1 -and $key -match '[a-z0-9]') { return [int][char]$key.ToUpperInvariant() }
  throw "Bilinmeyen tuş: $name"
}

function Content-Text([string]$text) { return @{ content = @(@{ type = "text"; text = $text }) } }

$Tools = @(
  @{ cap = "screen"; name = "screenshot"; description = "Ekranın görüntüsünü alır. Diğer araçlardaki x/y koordinatları bu görüntünün piksel koordinatlarıdır."; inputSchema = @{ type = "object"; properties = @{}; additionalProperties = $false } },
  @{ cap = "screen"; name = "screen_info"; description = "Ekran çözünürlüğünü, ölçeği ve odaktaki pencereyi döndürür."; inputSchema = @{ type = "object"; properties = @{}; additionalProperties = $false } },
  @{ cap = "windows"; name = "list_windows"; description = "Görünür üst düzey pencereleri listeler."; inputSchema = @{ type = "object"; properties = @{}; additionalProperties = $false } },
  @{ cap = "windows"; name = "focus_window"; description = "Başlığı verilen metni içeren pencereyi öne getirir."; inputSchema = @{ type = "object"; properties = @{ title = @{ type = "string" } }; required = @("title"); additionalProperties = $false } },
  @{ cap = "mouse"; name = "mouse_click"; description = "Ekran görüntüsü koordinatında tıklar."; inputSchema = @{ type = "object"; properties = @{ x = @{ type = "number" }; y = @{ type = "number" }; button = @{ type = "string"; enum = @("left", "right", "middle") }; double = @{ type = "boolean" } }; required = @("x", "y"); additionalProperties = $false } },
  @{ cap = "mouse"; name = "mouse_move"; description = "İmleci ekran görüntüsü koordinatına taşır."; inputSchema = @{ type = "object"; properties = @{ x = @{ type = "number" }; y = @{ type = "number" } }; required = @("x", "y"); additionalProperties = $false } },
  @{ cap = "mouse"; name = "mouse_scroll"; description = "Verilen konumda tekerlekle kaydırır (pozitif yukarı)."; inputSchema = @{ type = "object"; properties = @{ x = @{ type = "number" }; y = @{ type = "number" }; amount = @{ type = "integer"; minimum = -20; maximum = 20 } }; required = @("x", "y", "amount"); additionalProperties = $false } },
  @{ cap = "mouse"; name = "mouse_drag"; description = "Bir noktadan diğerine sürükler."; inputSchema = @{ type = "object"; properties = @{ fromX = @{ type = "number" }; fromY = @{ type = "number" }; toX = @{ type = "number" }; toY = @{ type = "number" } }; required = @("fromX", "fromY", "toX", "toY"); additionalProperties = $false } },
  @{ cap = "keyboard"; name = "type_text"; description = "Odaktaki alana metin yazar (Unicode, en fazla 2000 karakter)."; inputSchema = @{ type = "object"; properties = @{ text = @{ type = "string"; maxLength = 2000 } }; required = @("text"); additionalProperties = $false } },
  @{ cap = "keyboard"; name = "key_press"; description = "Tuş veya kısayol gönderir, örn. 'enter', 'ctrl+s', 'alt+tab'."; inputSchema = @{ type = "object"; properties = @{ keys = @{ type = "string" } }; required = @("keys"); additionalProperties = $false } },
  @{ cap = "clipboard"; name = "clipboard_get"; description = "Panodaki metni okur."; inputSchema = @{ type = "object"; properties = @{}; additionalProperties = $false } },
  @{ cap = "clipboard"; name = "clipboard_set"; description = "Panoya metin yazar."; inputSchema = @{ type = "object"; properties = @{ text = @{ type = "string"; maxLength = 20000 } }; required = @("text"); additionalProperties = $false } },
  @{ cap = "apps"; name = "open_url"; description = "Bir https adresini varsayılan tarayıcıda açar."; inputSchema = @{ type = "object"; properties = @{ url = @{ type = "string" } }; required = @("url"); additionalProperties = $false } },
  @{ cap = "apps"; name = "launch_app"; description = "İzinli bir uygulamayı başlatır: notepad, calc, mspaint, explorer, msedge, chrome, firefox, code."; inputSchema = @{ type = "object"; properties = @{ name = @{ type = "string"; enum = @("notepad", "calc", "mspaint", "explorer", "msedge", "chrome", "firefox", "code") } }; required = @("name"); additionalProperties = $false } },
  @{ cap = "*"; name = "wait"; description = "Arayüzün tepki vermesi için bekler (en fazla 5000 ms)."; inputSchema = @{ type = "object"; properties = @{ ms = @{ type = "integer"; minimum = 50; maximum = 5000 } }; required = @("ms"); additionalProperties = $false } }
)
$Enabled = @($Tools | Where-Object { $_.cap -eq "*" -or $caps -contains $_.cap })

function Summarize($name, $a) {
  switch ($name) {
    "type_text" { $full = [string]$a.text; $t = $full; if ($t.Length -gt 60) { $t = $t.Substring(0, 60) + "…" }; return "Metin yaz: `"$t`" ($($full.Length) karakter)" }
    "key_press" { return "Tuş: $($a.keys)" }
    "mouse_click" { return "Tıkla ($($a.button)) x=$($a.x) y=$($a.y)$(if ($a.double) { ' çift' })" }
    "mouse_move" { return "İmleç x=$($a.x) y=$($a.y)" }
    "mouse_scroll" { return "Kaydır $($a.amount) @ x=$($a.x) y=$($a.y)" }
    "mouse_drag" { return "Sürükle ($($a.fromX),$($a.fromY)) → ($($a.toX),$($a.toY))" }
    "focus_window" { return "Pencereyi öne getir: $($a.title)" }
    "clipboard_set" { return "Panoya yaz ($(([string]$a.text).Length) karakter)" }
    "clipboard_get" { return "Panoyu oku" }
    "open_url" { return "URL aç: $($a.url)" }
    "launch_app" { return "Uygulama başlat: $($a.name)" }
    "wait" { return "Bekle $($a.ms) ms" }
    default { return $name }
  }
}

function Invoke-Tool($name, $a) {
  switch ($name) {
    "screen_info" {
      $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $fg = Foreground-Info
      return Content-Text ("Sanal ekran: {0}x{1} (başlangıç {2},{3}). Son görüntü ölçeği: {4:N3}. Odaktaki pencere: '{5}' ({6})." -f $vs.Width, $vs.Height, $vs.X, $vs.Y, $script:imageScale, $fg.title, $fg.process)
    }
    "screenshot" {
      $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $bitmap = New-Object System.Drawing.Bitmap($vs.Width, $vs.Height)
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      $graphics.CopyFromScreen($vs.Location, [System.Drawing.Point]::Empty, $vs.Size)
      $graphics.Dispose()
      $maxWidth = 1366
      $scale = [Math]::Max(1.0, $vs.Width / $maxWidth)
      $width = [int][Math]::Round($vs.Width / $scale); $height = [int][Math]::Round($vs.Height / $scale)
      $resized = New-Object System.Drawing.Bitmap($bitmap, $width, $height)
      $bitmap.Dispose()
      $stream = New-Object System.IO.MemoryStream
      $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
      $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
      $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]80)
      $resized.Save($stream, $codec, $params)
      $resized.Dispose()
      $script:imageScale = $scale
      $script:origin = $vs.Location
      $data = [Convert]::ToBase64String($stream.ToArray())
      $stream.Dispose()
      return @{ content = @(
        @{ type = "image"; data = $data; mimeType = "image/jpeg" },
        @{ type = "text"; text = ("Görüntü {0}x{1}; gerçek ekran {2}x{3}. Koordinatları bu görüntüye göre ver." -f $width, $height, $vs.Width, $vs.Height) }
      ) }
    }
    "list_windows" {
      $lines = foreach ($hwnd in [TaxCliInput]::Windows()) {
        $rect = New-Object TaxCliInput+RECT
        [void][TaxCliInput]::GetWindowRect($hwnd, [ref]$rect)
        $procId = [uint32]0; [void][TaxCliInput]::GetWindowThreadProcessId($hwnd, [ref]$procId)
        $proc = ""; try { $proc = (Get-Process -Id $procId -ErrorAction Stop).ProcessName } catch {}
        "- '{0}' [{1}] konum {2},{3} boyut {4}x{5}" -f [TaxCliInput]::Title($hwnd), $proc, $rect.Left, $rect.Top, ($rect.Right - $rect.Left), ($rect.Bottom - $rect.Top)
      }
      return Content-Text (($lines | Select-Object -First 60) -join "`n")
    }
    "focus_window" {
      $needle = ([string]$a.title).ToLowerInvariant()
      foreach ($hwnd in [TaxCliInput]::Windows()) {
        if ([TaxCliInput]::Title($hwnd).ToLowerInvariant().Contains($needle)) {
          if ([TaxCliInput]::IsIconic($hwnd)) { [void][TaxCliInput]::ShowWindow($hwnd, 9) }
          [void][TaxCliInput]::SetForegroundWindow($hwnd)
          return Content-Text ("Öne getirildi: " + [TaxCliInput]::Title($hwnd))
        }
      }
      throw "Pencere bulunamadı: $($a.title)"
    }
    "mouse_move" { $p = To-Screen $a.x $a.y; [void][TaxCliInput]::SetCursorPos($p[0], $p[1]); return Content-Text "İmleç taşındı." }
    "mouse_click" {
      $p = To-Screen $a.x $a.y; [void][TaxCliInput]::SetCursorPos($p[0], $p[1]); Start-Sleep -Milliseconds 40
      $button = if ($a.button) { [string]$a.button } else { "left" }
      $flags = @{ left = @(0x2, 0x4); right = @(0x8, 0x10); middle = @(0x20, 0x40) }[$button]
      $count = if ($a.double) { 2 } else { 1 }
      for ($i = 0; $i -lt $count; $i++) { [TaxCliInput]::Mouse($flags[0], 0); [TaxCliInput]::Mouse($flags[1], 0); Start-Sleep -Milliseconds 60 }
      return Content-Text "Tıklandı."
    }
    "mouse_scroll" {
      $p = To-Screen $a.x $a.y; [void][TaxCliInput]::SetCursorPos($p[0], $p[1])
      $amount = [Math]::Max(-20, [Math]::Min(20, [int]$a.amount))
      # Wheel delta is a signed value carried in an unsigned field.
      [TaxCliInput]::Mouse(0x0800, [BitConverter]::ToUInt32([BitConverter]::GetBytes([int32](120 * $amount)), 0))
      return Content-Text "Kaydırıldı."
    }
    "mouse_drag" {
      $from = To-Screen $a.fromX $a.fromY; $to = To-Screen $a.toX $a.toY
      [void][TaxCliInput]::SetCursorPos($from[0], $from[1]); [TaxCliInput]::Mouse(0x2, 0)
      for ($i = 1; $i -le 12; $i++) {
        [void][TaxCliInput]::SetCursorPos([int]($from[0] + ($to[0] - $from[0]) * $i / 12), [int]($from[1] + ($to[1] - $from[1]) * $i / 12)); Start-Sleep -Milliseconds 15
      }
      [TaxCliInput]::Mouse(0x4, 0)
      return Content-Text "Sürüklendi."
    }
    "type_text" { [TaxCliInput]::Text([string]$a.text); return Content-Text "Yazıldı." }
    "key_press" {
      $codes = @(([string]$a.keys -split "\+") | ForEach-Object { Resolve-Key $_ })
      foreach ($code in $codes) { [TaxCliInput]::Key([uint16]$code, $false, $Extended -contains $code) }
      [array]::Reverse($codes)
      foreach ($code in $codes) { [TaxCliInput]::Key([uint16]$code, $true, $Extended -contains $code) }
      return Content-Text "Gönderildi: $($a.keys)"
    }
    "clipboard_get" { $text = [System.Windows.Forms.Clipboard]::GetText(); return Content-Text $(if ($text) { $text } else { "(pano boş)" }) }
    "clipboard_set" { [System.Windows.Forms.Clipboard]::SetText([string]$a.text); return Content-Text "Panoya yazıldı." }
    "open_url" {
      $uri = [Uri][string]$a.url
      if ($uri.Scheme -ne "https") { throw "Yalnızca https adresleri açılabilir." }
      Start-Process $uri.AbsoluteUri
      return Content-Text "Açıldı: $($uri.AbsoluteUri)"
    }
    "launch_app" {
      $map = @{ notepad = "notepad.exe"; calc = "calc.exe"; mspaint = "mspaint.exe"; explorer = "explorer.exe"; msedge = "msedge.exe"; chrome = "chrome.exe"; firefox = "firefox.exe"; code = "code" }
      $exe = $map[[string]$a.name]
      if (-not $exe) { throw "Bu uygulama izinli değil." }
      Start-Process $exe
      return Content-Text "Başlatıldı: $($a.name)"
    }
    "wait" { Start-Sleep -Milliseconds ([Math]::Max(50, [Math]::Min(5000, [int]$a.ms))); return Content-Text "Beklendi." }
    default { throw "Bilinmeyen araç: $name" }
  }
}

while ($true) {
  $line = $stdin.ReadLine()
  if ($null -eq $line) { break }
  if (-not $line.Trim()) { continue }
  try { $message = $line | ConvertFrom-Json } catch { continue }
  $id = $message.id
  $method = [string]$message.method
  if ($null -eq $id) { continue } # notifications need no reply
  try {
    switch ($method) {
      "initialize" {
        $version = if ($message.params.protocolVersion) { [string]$message.params.protocolVersion } else { "2025-06-18" }
        Write-Message @{ jsonrpc = "2.0"; id = $id; result = @{ protocolVersion = $version; capabilities = @{ tools = @{ listChanged = $false } }; serverInfo = @{ name = "taxcli-computer"; version = "1.0.0" }; instructions = "Windows masaüstünü kontrol eder. Önce screenshot al; koordinatları görüntüye göre ver. Her eylem TaxCLI tarafından denetlenir ve reddedilebilir." } }
      }
      "ping" { Write-Message @{ jsonrpc = "2.0"; id = $id; result = @{} } }
      "tools/list" {
        $list = @($Enabled | ForEach-Object { @{ name = $_.name; description = $_.description; inputSchema = $_.inputSchema } })
        Write-Message @{ jsonrpc = "2.0"; id = $id; result = @{ tools = $list } }
      }
      "tools/call" {
        $name = [string]$message.params.name
        $arguments = $message.params.arguments
        if (-not ($Enabled | Where-Object { $_.name -eq $name })) { throw "Bu araç TaxCLI ayarlarında kapalı: $name" }
        $decision = Request-Authorization $name (Summarize $name $arguments)
        if (-not $decision.allow) {
          Write-Message @{ jsonrpc = "2.0"; id = $id; result = @{ isError = $true; content = @(@{ type = "text"; text = ("TaxCLI eylemi reddetti: " + [string]$decision.reason) }) } }
        } else {
          $result = Invoke-Tool $name $arguments
          Write-Message @{ jsonrpc = "2.0"; id = $id; result = $result }
        }
      }
      default { Write-Message @{ jsonrpc = "2.0"; id = $id; error = @{ code = -32601; message = "Desteklenmeyen yöntem: $method" } } }
    }
  } catch {
    Write-Message @{ jsonrpc = "2.0"; id = $id; result = @{ isError = $true; content = @(@{ type = "text"; text = [string]$_.Exception.Message }) } }
  }
}
