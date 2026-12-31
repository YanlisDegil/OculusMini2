// Oculus Mini 2 — ESP32-S3 Sense kolye firmware'i (TASLAK).
// DURUM: Derlenmedi, gerçek donanımla test edilmedi (bkz. README.md).
// Tasarım: BLE kontrol/telemetri (§132), Wi-Fi üzerinden JPEG/MJPEG akış
// (§133 ADR), düğme olayları, pil telemetrisi, watchdog ve güvenli durum.
// Pin tanımları DOĞRULANACAK yer işaretleridir; gerçek kart datasheet'i ile
// doldurulmadan üretim kolyesinde kullanılmamalıdır.

#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include "ble_protocol.h"

// --- DOĞRULANACAK pin/tabak ayarları (hardware/pinout.md ile karşılaştır) ---
#define PIN_BUTTON 21        // TODO(datasheet): fiziksel düğme pimi
#define PIN_BATTERY_ADC 4    // TODO(datasheet): pil ADC pimi (bölücü katsayısı ile)
#define BATTERY_DIVIDER 2.0f // TODO: gerçek bölücü dirençleriyle ölçülecek
#define BUTTON_DEBOUNCE_MS 60
#define WATCHDOG_TIMEOUT_S 10

namespace {
BLECharacteristic* g_batteryChar = nullptr;
BLECharacteristic* g_cameraStateChar = nullptr;
BLECharacteristic* g_buttonChar = nullptr;
BLECharacteristic* g_commandChar = nullptr;
bool g_cameraReady = false;
unsigned long g_lastButtonMs = 0;
int g_lastButtonLevel = HIGH;
}  // namespace

static void sendAck(uint8_t status) {
  uint8_t packet[4] = {oculus_ble::kProtocolVersion, oculus_ble::kMsgAck, status, 0};
  packet[3] = oculus_ble::crc8(packet, 3);
  g_commandChar->setValue(packet, sizeof(packet));
  g_commandChar->notify();
}

static uint8_t readBatteryPercent() {
  int raw = analogRead(PIN_BATTERY_ADC);
  float voltage = (raw / 4095.0f) * 3.3f * BATTERY_DIVIDER;
  // Li-Po 3.0V=%0 .. 4.2V=%100 kaba eşleme (kalibrasyon gerekli)
  float pct = (voltage - 3.0f) / 1.2f * 100.0f;
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  return static_cast<uint8_t>(pct);
}

class CommandCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* ch) override {
    const uint8_t* data = ch->getData();
    size_t len = ch->getValue().length();
    if (len < 3 || data[0] != oculus_ble::kProtocolVersion) {
      sendAck(0xE1);  // hatalı sürüm/biçim
      return;
    }
    if (oculus_ble::crc8(data, static_cast<uint8_t>(len - 1)) != data[len - 1]) {
      sendAck(0xE2);  // CRC hatası
      return;
    }
    switch (data[1]) {
      case oculus_ble::kMsgPing:
        sendAck(0x00);
        break;
      case oculus_ble::kMsgRequestBattery: {
        uint8_t pct = readBatteryPercent();
        g_batteryChar->setValue(&pct, 1);
        g_batteryChar->notify();
        sendAck(0x00);
        break;
      }
      case oculus_ble::kMsgSetCamera:
        // TODO: kamera başlat/durdur gerçek akış katmanına bağlanacak (§133)
        sendAck(g_cameraReady ? 0x00 : 0xE3);
        break;
      default:
        sendAck(0xE4);
        break;
    }
  }
};

static void initBle() {
  BLEDevice::init("OculusMini2");
  BLEServer* server = BLEDevice::createServer();
  BLEService* service = server->createService(oculus_ble::kServiceUuid);

  g_batteryChar = service->createCharacteristic(
      oculus_ble::kCharBatteryUuid, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  g_cameraStateChar = service->createCharacteristic(
      oculus_ble::kCharCameraStateUuid, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  g_buttonChar = service->createCharacteristic(
      oculus_ble::kCharButtonEventUuid, BLECharacteristic::PROPERTY_NOTIFY);
  g_commandChar = service->createCharacteristic(
      oculus_ble::kCharCommandUuid, BLECharacteristic::PROPERTY_WRITE);
  service->createCharacteristic(oculus_ble::kCharDeviceInfoUuid,
                                BLECharacteristic::PROPERTY_READ)
      ->setValue("OculusMini2|fw=2.0.0-prototype|hw=revTBD");
  service->createCharacteristic(oculus_ble::kCharPairingUuid,
                                BLECharacteristic::PROPERTY_WRITE)
      ->setValue("");  // token yalnızca yazılır, asla geri okunmaz

  g_commandChar->setCallbacks(new CommandCallbacks());
  g_batteryChar->addDescriptor(new BLE2902());
  g_cameraStateChar->addDescriptor(new BLE2902());
  g_buttonChar->addDescriptor(new BLE2902());

  uint8_t pct = readBatteryPercent();
  g_batteryChar->setValue(&pct, 1);
  uint8_t camState = 0;
  g_cameraStateChar->setValue(&camState, 1);

  service->start();
  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(oculus_ble::kServiceUuid);
  advertising->start();
}

static void pollButton() {
  const unsigned long now = millis();
  int level = digitalRead(PIN_BUTTON);
  if (level != g_lastButtonLevel && now - g_lastButtonMs > BUTTON_DEBOUNCE_MS) {
    g_lastButtonMs = now;
    g_lastButtonLevel = level;
    if (level == LOW) {
      uint8_t event = 1;  // kısa basma; uzun basma ölçümü TODO (§137)
      g_buttonChar->setValue(&event, 1);
      g_buttonChar->notify();
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  analogReadResolution(12);
  // TODO: esp_camera_init gerçek pin haritasıyla (XIAO ESP32-S3 Sense)
  // kalibrasyon sonrası g_cameraReady = true; Bildirimi güncelle.
  initBle();
  // TODO: watchdog (esp_task_wdt) + Wi-Fi akış sunucusu (§131, §133)
}

void loop() {
  pollButton();
  delay(10);
}
