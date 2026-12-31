import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { parseFile } from "./marketplace-import.ts";

test("csv TikTok: ID panjang utuh, baris keterangan dilewati, dua produk satu pesanan", async () => {
  const csv = [
    "Order ID,Order Status,Created Time,Product Name,Quantity,Order Amount,Recipient",
    "Platform unique order ID.,Status,Time,Name,Qty,Amount,Name",
    '579123456789012345,Completed,01/12/2026 10:15:00,"Buku A, edisi 2",1,"IDR 150,000",x',
    '579123456789012345,Completed,01/12/2026 10:15:00,Buku B,2,"IDR 150,000",x',
  ].join("\n");
  const { orders, dilewati } = await parseFile("a.csv", Buffer.from(csv));
  assert.equal(dilewati, 1);
  assert.deepEqual(orders, [{
    order_id: "579123456789012345", status: "Completed", total: 150000, ordered_at: "2026-12-01T03:15:00.000Z",
    items: [{ name: "Buku A, edisi 2", qty: 1 }, { name: "Buku B", qty: 2 }],
  }]);
});

test("xlsx Shopee: kolom Indonesia, angka bertitik", async () => {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet("orders");
  s.addRow(["No. Pesanan", "Status Pesanan", "Alasan", "Waktu Pesanan Dibuat", "Nama Produk", "Jumlah", "Total Pembayaran"]);
  s.addRow(["2612ABC", "Selesai", null, "2026-12-02 08:00", "Buku C", "3", "85.000"]);
  const { orders } = await parseFile("a.xlsx", Buffer.from(await wb.xlsx.writeBuffer()));
  assert.equal(orders[0].total, 85000);
  assert.equal(orders[0].ordered_at, "2026-12-02T01:00:00.000Z");
  assert.deepEqual(orders[0].items, [{ name: "Buku C", qty: 3 }]);
});

test("kolom kurang: pesan jelas", async () => {
  await assert.rejects(parseFile("a.csv", Buffer.from("x,y\n1,2")), /Kolom tidak ditemukan/);
  await assert.rejects(parseFile("a.pdf", Buffer.from("")), /xlsx atau \.csv/);
});
