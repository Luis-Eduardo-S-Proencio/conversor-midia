# Gravações de fala dos testes do Transcrever áudio (tests/fixtures/audio), pelas vozes do próprio Windows, em WAV de
# 16 kHz, 16 bits, mono: o formato que o Whisper usa por dentro.
#   - System.Speech: "Microsoft Maria Desktop" (pt-BR) e "Microsoft Zira Desktop" (en-US).
#   - Vozes OneCore (Windows.Media.SpeechSynthesis): "Microsoft Maria" e "Microsoft Daniel" (pt-BR), para o diálogo de
#     duas pessoas do "Separar quem fala".
# Não fazem parte do `npm run fixtures` (precisam do Windows com as vozes em português). Só grava o que ainda não existe;
# com -Force, refaz tudo. Para gerar:
#   powershell -ExecutionPolicy Bypass -File scripts/generate-speech-fixtures.ps1 [-Force]
# O arquivo fica em UTF-8 com BOM: sem ele, o Windows PowerShell 5.1 o lê como ANSI e a voz fala os acentos
# como símbolos ("São" vira "S ã libra o").
# Os testes conferem palavras-chave do texto que sai, não o texto exato: outra voz ou outra versão do Windows mudam a fala.
param([switch]$Force)

Add-Type -AssemblyName System.Speech
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]

$out = Join-Path $PSScriptRoot '..\tests\fixtures\audio'
New-Item -ItemType Directory -Force $out | Out-Null
$rate = 16000

# Cada gravação é uma lista de falas (voz e texto), com 0,7 s de silêncio entre elas.
$recordings = [ordered]@{
  # Curta (cerca de 8 s): a maioria dos testes, que só precisam de um resultado.
  'fala-curta.wav' = @(@{ voice = 'sapi:Microsoft Maria Desktop'; text = 'Bom dia. Esta é uma gravação de teste. O gato dorme no sofá da sala.' })
  # Longa (mais de 30 s): passa da primeira janela do Whisper, para conferir a emenda dos pedaços e os tempos.
  'fala-longa.wav' = @(@{ voice = 'sapi:Microsoft Maria Desktop'; text = 'Primeira parte. Hoje vamos falar sobre o tempo em São Paulo. Pela manhã o céu estava limpo e fazia muito calor. À tarde começou a chover forte, e as ruas do centro ficaram alagadas. Muitas pessoas esperaram a chuva passar dentro das lojas e dos cafés. No fim do dia, o sol voltou a aparecer entre as nuvens. A previsão para amanhã é de tempo firme, com temperatura agradável. Última parte. Obrigado por ouvir, e até a próxima semana.' })
  # Inglês: para o "Detectar sozinho" reconhecer outro idioma.
  'fala-ingles.wav' = @(@{ voice = 'sapi:Microsoft Zira Desktop'; text = 'Good morning. This is a short test recording. The weather is sunny today, and the children are playing in the park.' })
  # Nomes raros: sem a lista de nomes e palavras, o modelo escreve como ouve; com ela, como a pessoa escreveu.
  'nomes.wav' = @(@{ voice = 'sapi:Microsoft Maria Desktop'; text = 'A reunião com a doutora Kwiatkowski ficou para quinta-feira, em Guarapuava. Quem confirmou foi o senhor Wenceslau Pereira.' })
  # Duas pessoas conversando, uma de cada vez: cada uma fala de um assunto, para o teste saber quem disse o quê.
  'dialogo.wav' = @(
    @{ voice = 'onecore:Microsoft Maria'; text = 'Oi, tudo bem? Hoje cedo eu passei na padaria e comprei pão de queijo.' }
    @{ voice = 'onecore:Microsoft Daniel'; text = 'Que bom. Eu fiquei em casa assistindo o jogo de futebol na televisão.' }
    @{ voice = 'onecore:Microsoft Maria'; text = 'A padaria estava cheia, e o pão de queijo acabou rapidinho.' }
    @{ voice = 'onecore:Microsoft Daniel'; text = 'O jogo de futebol terminou empatado, mas foi muito emocionante.' }
    @{ voice = 'onecore:Microsoft Maria'; text = 'Amanhã eu volto na padaria mais cedo para comprar o pão.' }
    @{ voice = 'onecore:Microsoft Daniel'; text = 'E eu vou assistir o próximo jogo de futebol no estádio.' }
  )
}

$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Operation($operation, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  $task.Wait() | Out-Null
  $task.Result
}

# Um WAV inteiro (cabeçalho e dados) com a fala.
function Get-SapiWave([string]$voice, [string]$text) {
  $format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo($rate, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $memory = New-Object System.IO.MemoryStream
  try {
    $synth.SelectVoice($voice)
    $synth.SetOutputToAudioStream($memory, $format)
    $synth.Speak($text)
    # SetOutputToAudioStream grava só as amostras.
    return , $memory.ToArray()
  } finally {
    $synth.Dispose()
  }
}

function Get-OneCorePcm([string]$voice, [string]$text) {
  $synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
  $synth.Voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -eq $voice } | Select-Object -First 1
  if (-not $synth.Voice -or $synth.Voice.DisplayName -ne $voice) { throw "Voz não encontrada: $voice" }
  $stream = Wait-Operation ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $size = [uint32]$stream.Size
  $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
  $null = Wait-Operation ($reader.LoadAsync($size)) ([uint32])
  $bytes = New-Object byte[] $size
  $reader.ReadBytes($bytes)
  if ([BitConverter]::ToUInt32($bytes, 24) -ne $rate -or [BitConverter]::ToUInt16($bytes, 22) -ne 1 -or [BitConverter]::ToUInt16($bytes, 34) -ne 16) { throw "Formato inesperado da voz $voice" }
  # Procura o bloco de dados do WAV.
  $at = 12
  while ($at -lt $bytes.Length) {
    $id = [System.Text.Encoding]::ASCII.GetString($bytes, $at, 4)
    $length = [BitConverter]::ToUInt32($bytes, $at + 4)
    if ($id -eq 'data') { return , $bytes[($at + 8)..($at + 7 + $length)] }
    $at += 8 + $length + ($length % 2)
  }
  throw "WAV sem dados: $voice"
}

function Get-Pcm($part) {
  $engine, $voice = $part.voice -split ':', 2
  if ($engine -eq 'sapi') { return , (Get-SapiWave $voice $part.text) }
  return , (Get-OneCorePcm $voice $part.text)
}

function Write-Wave([string]$path, [byte[]]$pcm) {
  $header = New-Object System.IO.MemoryStream
  $writer = New-Object System.IO.BinaryWriter($header)
  $writer.Write([System.Text.Encoding]::ASCII.GetBytes('RIFF'))
  $writer.Write([uint32](36 + $pcm.Length))
  $writer.Write([System.Text.Encoding]::ASCII.GetBytes('WAVEfmt '))
  $writer.Write([uint32]16)
  $writer.Write([uint16]1)
  $writer.Write([uint16]1)
  $writer.Write([uint32]$rate)
  $writer.Write([uint32]($rate * 2))
  $writer.Write([uint16]2)
  $writer.Write([uint16]16)
  $writer.Write([System.Text.Encoding]::ASCII.GetBytes('data'))
  $writer.Write([uint32]$pcm.Length)
  $writer.Flush()
  [System.IO.File]::WriteAllBytes($path, [byte[]]($header.ToArray() + $pcm))
}

$pause = New-Object byte[] ([int]($rate * 2 * 0.7))
foreach ($name in $recordings.Keys) {
  $path = Join-Path $out $name
  if ((Test-Path $path) -and -not $Force) { continue }
  $pcm = New-Object System.Collections.Generic.List[byte]
  $first = $true
  foreach ($part in $recordings[$name]) {
    if (-not $first) { $pcm.AddRange($pause) }
    $pcm.AddRange([byte[]](Get-Pcm $part))
    $first = $false
  }
  Write-Wave $path $pcm.ToArray()
  "$name gravado"
}
