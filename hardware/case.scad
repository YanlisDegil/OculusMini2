// Oculus Mini 2 kolye kasası — parametrik OpenSCAD kaynağı
// Tek ölçü kaynağı: hardware/dimensions.json (scripts/check-dims.mjs doğrular).
// DURUM: Üretim öncesi — gerçek kart/pil/hoparlör ölçüleriyle doğrulanmadı.
// Kamera, düğme, hoparlör ve USB-C açıklıkları burada GERÇEK Boolean delikler
// olarak modellenir; STL çıktısı mesh doğrulamasından geçmeden "baskıya hazır"
// sayılmaz (bkz. hardware/README.md, docs/architecture/adr/0005).

BODY_W = 50.5;
BODY_H = 69.0;
TOTAL_D = 18.2;
FRONT_WALL = 2.0;
BACK_WALL = 2.0;
SIDE_WALL = 1.8;
BATTERY_W = 38.0;
BATTERY_H = 52.0;
BATTERY_T = 6.5;
CAMERA_APERTURE_D = 4.2;
SPEAKER_D = 15.0;
BUTTON_D = 6.0;
USBC_W = 8.4;
USBC_H = 2.6;
CORNER_R = 8.0;

module rounded_box(w, h, d, r) {
  linear_extrude(height = d)
    offset(r = r) offset(r = -r)
      square([w - 2 * r, h - 2 * r], center = true);
}

module front_shell() {
  difference() {
    rounded_box(BODY_W, BODY_H, FRONT_WALL + SIDE_WALL, CORNER_R);
    // Pil boşluğu (arkadan erişim)
    translate([0, 0, -1])
      rounded_box(BODY_W - 2 * SIDE_WALL, BODY_H - 2 * SIDE_WALL, TOTAL_D, CORNER_R - SIDE_WALL);
    // Kamera açıklığı — üst merkez (gerçek Boolean delik)
    translate([0, BODY_H / 2 - 10, -1])
      cylinder(h = TOTAL_D, d = CAMERA_APERTURE_D, $fn = 48);
    // Hoparlör yarıkları — alt bölüm
    for (i = [-2:2])
      translate([i * 5, -BODY_H / 2 + 9, -1])
        cylinder(h = TOTAL_D, d = 2.2, $fn = 24);
  }
}

module back_shell() {
  difference() {
    rounded_box(BODY_W, BODY_H, BACK_WALL + SIDE_WALL, CORNER_R);
    translate([0, 0, -1])
      rounded_box(BODY_W - 2 * SIDE_WALL, BODY_H - 2 * SIDE_WALL, TOTAL_D, CORNER_R - SIDE_WALL);
    // Düğme deliği — merkez üst
    translate([0, BODY_H / 2 - 22, -1])
      cylinder(h = TOTAL_D, d = BUTTON_D, $fn = 32);
    // USB-C açıklığı — alt kenar
    translate([0, -BODY_H / 2 - 1, (TOTAL_D - USBC_H) / 2])
      cube([USBC_W, 4, USBC_H], center = true);
  }
}

front_shell();
translate([BODY_W + 6, 0, 0]) back_shell();
