// pins.h — cum e legată consola la placă. Schema completă: console/README.md
//
// Placa implicită e ESP32-S3-DevKitC-1 N16R8 (env:esp32s3). Varianta pentru
// Raspberry Pi Pico (env:pico) e mai jos, pentru cine are unul.
#pragma once

#if defined(ARDUINO_ARCH_RP2040)
// ═════════════════════════ Raspberry Pi Pico (RP2040) ═════════════════════════

// ── Ecranul rotund GC9A01 240×240 — SPI0, desenat pe core 1 ──
#define PIN_RND_SCK   18
#define PIN_RND_MOSI  19
#define PIN_RND_MISO  16   // nelegat; SPI0 îl vrea configurat oricum
#define PIN_RND_CS    17
#define PIN_RND_DC    21
#define PIN_RND_RST   20
#define PIN_RND_BL    22   // PWM

// ── TFT ILI9341 2.4" 240×320 — SPI1, meniul ──
#define PIN_TFT_SCK   10
#define PIN_TFT_MOSI  11
#define PIN_TFT_MISO  28   // nelegat; SPI1 îl vrea configurat oricum
#define PIN_TFT_CS    13
#define PIN_TFT_DC    12
#define PIN_TFT_RST   14
#define PIN_TFT_BL    15

#define PIN_ENC_A     2    // CLK
#define PIN_ENC_B     3    // DT
#define PIN_ENC_SW    4
#define PIN_K1        5
#define PIN_K2        6
#define PIN_K3        7
#define PIN_SLIDER    26   // ADC0
#define PIN_POWER_SW  8
#define PIN_J2        9
#define PIN_PI_ALIVE  24   // VBUS-ul Pico-ului: HIGH când portul USB al Pi-ului dă tensiune
#define PIN_RING      1
#define PIN_LED_DATA  0

#define SPI_HZ_ROUND  62500000
#define SPI_HZ_TFT    40000000

#else
// ═════════════════════════ ESP32-S3-DevKitC-1 N16R8 ═════════════════════════
// De evitat pe N16R8: GPIO 19/20 (USB), 26-37 (flash + PSRAM), 0/3/45/46
// (pini de pornire), 38/48 (LED-ul RGB de pe placă), 43/44 (UART0).

// ── Ecranul rotund GC9A01 — SPI2 pe pinii lui direcți (IOMUX), deci 80 MHz ──
#define PIN_RND_SCK   12
#define PIN_RND_MOSI  11
#define PIN_RND_CS    10
#define PIN_RND_DC    9
#define PIN_RND_RST   13
#define PIN_RND_BL    14   // PWM

// ── TFT ILI9341 2.4" — SPI3 ──
#define PIN_TFT_SCK   4
#define PIN_TFT_MOSI  5
#define PIN_TFT_CS    6
#define PIN_TFT_DC    7
#define PIN_TFT_RST   15
#define PIN_TFT_BL    16

// ── Encoder (modul cu 5 pini: CLK, DT, SW, +, GND) — + la 3V3, NU la 5V ──
#define PIN_ENC_A     17   // CLK
#define PIN_ENC_B     18   // DT
#define PIN_ENC_SW    8

// ── Tastele (la GND, pull-up intern) ──
#define PIN_K1        39   // înapoi (ținut apăsat = meniul principal)
#define PIN_K2        40   // acțiune (bifează, următoarea piesă, aprinde/stinge)
#define PIN_K3        41   // vorbește cu Chronos

#define PIN_SLIDER    1    // ADC1_CH0; capetele potențiometrului la 3V3 și GND

// ── Pornire ──
#define PIN_POWER_SW  42   // butonul de metal cu reținere, la GND = ON
#define PIN_J2        2    // → 1k → baza BC547; colectorul pe pinul de semnal J2 al Pi-ului
#define PIN_PI_ALIVE  21   // 3V3-ul Pi-ului (pin 1) → 10k → aici, plus 100k spre GND
#define PIN_RING      47   // opțional: inelul LED al butonului, printr-un MOSFET (PWM)

// ── Banda RGBW (SK6812) — prin 74AHCT125 la 5V ──
#define PIN_LED_DATA  48   // pe unele plăci e și LED-ul RGB de pe placă: va clipi și el, e inofensiv

#define SPI_HZ_ROUND  80000000
#define SPI_HZ_TFT    40000000
#endif

// ── Comune ──
#define ENC_STEPS_PER_DETENT 4   // 2 dacă la un „clic" sare câte două rânduri
#define ENC_REVERSE   0          // 1 dacă merge invers
#define SLIDER_REVERSE 0
#define LED_COUNT     36   // 60 cm × 60 LED/m
#define LED_MAX_MA    1200 // plafon software pe toată banda
