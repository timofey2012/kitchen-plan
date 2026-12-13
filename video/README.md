# Как устроен этот монтаж (HyperFrames, без прав администратора)

Всё установлено портативно внутрь папки, ничего в систему и в PATH не прописывалось.

## Что где лежит

```
монтаж/
  исходники/            ваши IMG_2861…2867.MOV и два PNG
  tools/
    node-v22.24.0-win-x64/   портативный Node.js 22.24 (нужен ≥ 22.19)
    ffmpeg-9.1-essentials_build/  ffmpeg + ffprobe (нужны для рендера)
    whisper/Release/whisper-cli.exe  локальная расшифровка речи (CPU)
    preview/            контактные листы исходников
  work/
    node_modules/hyperframes   сам CLI (v0.10.41), локально
    make-captions.mjs    генератор субтитров рилса
    make-cut-captions.mjs генератор субтитров для нарезки
    reel/                проект рилса (IMG_2864)
      index.html         корневая композиция (видео + сцены)
      IMG_2864.mp4       исходник, перекодирован HEVC → H.264 (браузеры не умеют HEVC)
      words.json         слова с таймингами (whisper large-v3-turbo, ru)
      compositions/
        hud.html         прогресс-бар + плашки «Дубль 1 / Брак / Дубль 2»
        captions.html    кинетические субтитры (генерируются скриптом)
        endcard.html     финальная карточка
      renders/           готовые mp4
    cut/                 проект нарезки из всех дублей
    cuts/                расшифровки, планы нарезки, фильтры ffmpeg
      asr/               *T.json (обычный прогон), *V.json (с VAD)
      wav/               нормализованный звук 16 кГц для whisper
      words.mjs          json-full → слова с таймингами
      final-from-t.mjs   слова + привязка к фразам VAD
      make-plan.mjs      какие фразы оставить
      build-cut.mjs      фильтр ffmpeg + слова на таймлайне нарезки
```

## Команды (из папки work/reel)

В текущей сессии PowerShell сначала добавьте инструменты в PATH:

```powershell
$t='C:\Users\pikulevtd\монтаж\tools'
$env:PATH="$t\node-v22.24.0-win-x64;$t\ffmpeg-9.1-essentials_build\bin;$env:PATH"
```

Дальше:

```powershell
node ..\node_modules\hyperframes\bin\hyperframes.mjs preview   # живой предпросмотр в браузере
node ..\node_modules\hyperframes\bin\hyperframes.mjs check     # lint + runtime + layout
node ..\node_modules\hyperframes\bin\hyperframes.mjs render --quality draft -o renders/draft.mp4
node ..\node_modules\hyperframes\bin\hyperframes.mjs render -o renders/final.mp4
```

Пересобрать субтитры после правки текста:

```powershell
cd ..
node make-captions.mjs
```

## Как править

- **Текст субтитров** — `words.json` (массив слов с `start`/`end`), затем пересобрать `node make-captions.mjs`.
- **Цвет/шрифт субтитров** — `ACCENT`/`INK` и CSS в `make-captions.mjs`.
- **Плашки и прогресс** — `reel/compositions/hud.html`.
- **Финальная карточка** — `reel/compositions/endcard.html`.
- **Тайминги, панчи, тряска** — скрипт в `reel/index.html`.
- **Другое видео** — `hyperframes init <name> --video ..\..\исходники\IMG_2865.MOV --language ru`.

## Автоматический монтаж из всех дублей

Текст и границы фраз берутся из двух прогонов whisper (обычный и с VAD), из речи
выбрасываются дубли, оговорки, мат и мёртвые паузы:

```powershell
cd work\cuts
node words.mjs asr\IMG_2866T.json asr\IMG_2866.words.json        # слова с таймингами
node final-from-t.mjs asr\IMG_2866.words.json asr\IMG_2866V.json asr\IMG_2866.final.json
node make-plan.mjs asr\IMG_2866.final.json asr\IMG_2866V.json plan.json "0,1,2,3,4,5,9,10,11,12,13,14,15,16,17,18,19,20,21"
node build-cut.mjs plan.json out                                  # filter.txt + words.json для субтитров
```

Список номеров в `make-plan.mjs` — это оставленные фразы (нумерация печатается
`final-from-t.mjs`). Дальше `out\filter.txt` скармливается ffmpeg, а `out\words.json`
идёт в `node make-cut-captions.mjs` для субтитров уже нарезанного видео.

## Готовый файл и звук

- `монтаж\cut_all_takes.mp4` — смонтированное видео из всех дублей (74,5 с, без оговорок и пауз),
  субтитры с караоке-подсветкой, карточки графиков, финальная плашка.
- `монтаж\reel_IMG_2864.mp4` — стилизованный рилс из IMG_2864 с плашками «Дубль / Брак».

Оба — 1080×1920, 30 fps, H.264 + AAC.

Исходная дорожка была очень тихой (−33 LUFS), поэтому звук отдельно нормализован
до ≈ −14,5 LUFS (как у Reels/TikTok) с обрезкой низа и лимитером, видео при этом не перекодировалось:

```powershell
# 1) замер
ffmpeg -hide_banner -nostats -i master.mp4 -af "highpass=f=80,loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json" -f null -
# 2) нормализация по замеренным значениям
ffmpeg -i master.mp4 -c:v copy -af "highpass=f=80,loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=...:measured_TP=...:measured_LRA=...:measured_thresh=...:offset=...:linear=true" -c:a aac -b:a 192k -movflags +faststart out.mp4
```

Ненормализованные мастера лежат в `work\cut\renders\master_unnormalized.mp4` и
`work\reel\renders\master_unnormalized.mp4`.
Если правите тайминги в проекте — рендерите заново и повторите нормализацию этой же командой.

## Ограничения этой машины

- 8 ГБ ОЗУ, свободно было < 1 ГБ: рендер идёт в low-memory режиме (1 воркер), это медленнее.
- Закройте лишние вкладки Chrome перед финальным рендером.
- Видео 1080×1920, 30 fps, H.264 — совместимо с Reels/TikTok/Shorts.
