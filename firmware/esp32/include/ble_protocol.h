#pragma once
// Oculus Mini 2 — BLE GATT protokolü (Devre §132, ADR-0006).
// Video BLE ile taşınmaz; BLE yalnızca kontrol/telemetri içindir.
// Paket biçimi: [version=1][msgType][payload...CRC8] — uzunluk büyük uç vermez,
// payload en fazla 64 byte; bütünlük CRC-8 ile doğrulanır.

#include <cstdint>

namespace oculus_ble {

inline constexpr const char* kServiceUuid = "7e2c0001-4d6f-4a1e-9b2c-1a2b3c4d0001";
inline constexpr const char* kCharBatteryUuid = "7e2c0002-4d6f-4a1e-9b2c-1a2b3c4d0002";   // RO, notify (uint8 %)
inline constexpr const char* kCharDeviceInfoUuid = "7e2c0003-4d6f-4a1e-9b2c-1a2b3c4d0003"; // RO, "OM2 | fw 2.0.0 | hw rev?"
inline constexpr const char* kCharCameraStateUuid = "7e2c0004-4d6f-4a1e-9b2c-1a2b3c4d0004"; // RO, notify (0 kapalı,1 hazır,2 akış)
inline constexpr const char* kCharButtonEventUuid = "7e2c0005-4d6f-4a1e-9b2c-1a2b3c4d0005"; // notify
inline constexpr const char* kCharCommandUuid = "7e2c0006-4d6f-4a1e-9b2c-1a2b3c4d0006";     // WO (komut + ack)
inline constexpr const char* kCharPairingUuid = "7e2c0007-4d6f-4a1e-9b2c-1a2b3c4d0007";     // WO (tek kullanımlık token)

inline constexpr uint8_t kProtocolVersion = 1;
inline constexpr uint8_t kMsgAck = 0x01;
inline constexpr uint8_t kMsgSetCamera = 0x02;
inline constexpr uint8_t kMsgRequestBattery = 0x03;
inline constexpr uint8_t kMsgPing = 0x04;

inline uint8_t crc8(const uint8_t* data, uint8_t len) {
  uint8_t crc = 0;
  for (uint8_t i = 0; i < len; i++) {
    crc ^= data[i];
    for (int b = 0; b < 8; b++) crc = (crc & 0x80) ? (crc << 1) ^ 0x07 : crc << 1;
  }
  return crc;
}

}  // namespace oculus_ble
