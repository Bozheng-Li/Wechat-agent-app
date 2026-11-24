"""Synthetic parser and frame regression cases; no credentials, sockets or user data."""
from pathlib import Path
import struct
import sys
import unittest
import zlib
from unittest import mock

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "runtime" / "wechat39"))
from proto import longlink as wire

LIMIT = 16 * 1024 * 1024


def synthetic_frame(plaintext, compressed=True, checksum=True, raw_len=None, comp_len=None, compressed_data=None):
    data = compressed_data if compressed_data is not None else zlib.compress(plaintext, 9) if compressed else plaintext
    ciphertext = wire.aes.cbc_encrypt(wire.DEFAULT_KEY, wire.DEFAULT_KEY, data)
    header = bytearray(b"\xbf\x00\x5f" if checksum else b"\xbe\x00\x5f")
    header += struct.pack(">II", wire.VER, 42) + b"x" * 15
    header += wire.vi(138) + wire.vi(len(plaintext) if raw_len is None else raw_len)
    header += wire.vi(len(data) if comp_len is None else comp_len) + wire.vi(0) + wire.vi(15)
    if checksum:
        header += wire.vi(wire.checksum_a(len(plaintext), plaintext, 42))
    header += b"\x00\x00\x00\x00\x00\x00\x00"
    header[1] = (len(header) << 2) | int(compressed)
    total = 16 + len(header) + len(ciphertext)
    return struct.pack(">IIII", total, wire.FRAME_MAGIC, 0x79, 1) + header + ciphertext


class ProtocolAudit(unittest.TestCase):
    def test_uint64_and_noncanonical_legal_varints(self):
        for value in (0, 127, 128, (1 << 63), (1 << 64) - 1):
            encoded = wire.vi(value)
            self.assertEqual(wire.rvi(encoded, 0), (value, len(encoded)))
        self.assertEqual(wire.rvi(b"\x80\x00", 0), (0, 2))
        self.assertEqual(wire.rvi(wire.vi(-13), 0)[0], (1 << 64) - 13)

    def test_invalid_varints_are_protocol_errors(self):
        for encoded in (b"\x80" * 9 + b"\x02", b"\x80" * 10 + b"\x00", b"\x80"):
            with self.subTest(encoded=encoded.hex()), self.assertRaises(wire.ProtocolError):
                wire.rvi(encoded, 0)
        with self.assertRaises(wire.ProtocolError):
            wire.rvi(b"\x00", -1)

    def test_invalid_protobuf_tags_and_fixed_fields_are_protocol_errors(self):
        for encoded in (b"\x00\x00", b"\x02\x00", wire.vi(0x20000000 << 3) + b"\x00",
                        b"\x0d\x01", b"\x09\x01", b"\x0a\x80", b"\x08" + b"\x80" * 9 + b"\x02"):
            with self.subTest(encoded=encoded.hex()), self.assertRaises(wire.ProtocolError):
                wire.parse_pb(encoded)
        valid = wire.fv(0x1fffffff, (1 << 64) - 1) + b"\x0d" + struct.pack("<I", 0xffffffff) + b"\x11" + struct.pack("<Q", (1 << 64) - 1)
        self.assertEqual(wire.parse_pb(valid), [(0x1fffffff, 0, (1 << 64) - 1), (1, 5, 0xffffffff), (2, 1, (1 << 64) - 1)])

    def test_legal_compressed_uncompressed_and_server_headers_roundtrip(self):
        payload = b"synthetic frame " + wire.fv(12, (1 << 64) - 1)
        for compressed in (True, False):
            for checksum in (True, False):
                with self.subTest(compressed=compressed, checksum=checksum):
                    info, decoded = wire.parse_frame(synthetic_frame(payload, compressed, checksum))
                    self.assertEqual(decoded, payload)
                    self.assertEqual(info["a_ok"], checksum)
        _, decoded = wire.parse_frame(synthetic_frame(b""))
        self.assertEqual(decoded, b"")
        # A full PKCS#7 block is legal when compressed bytes are 16-byte aligned.
        aligned = next(bytes(range(n)) for n in range(1, 200) if len(zlib.compress(bytes(range(n)), 9)) % 16 == 0)
        self.assertEqual(wire.parse_frame(synthetic_frame(aligned))[1], aligned)
        sys.path.insert(0, str(ROOT / "runtime"))
        from native_login_worker import captured_sync
        cursor = wire.fv(1, 7)
        body = next(wire.ld(3, cursor) + wire.ld(9, bytes(range(n))) for n in range(1, 200)
                    if len(zlib.compress(wire.ld(3, cursor) + wire.ld(9, bytes(range(n))), 9)) % 16 == 0)
        captured = captured_sync(synthetic_frame(body), {"host": "127.0.0.1", "port": 8080}, wire.DEFAULT_KEY, wire.DEFAULT_S08)
        self.assertEqual(captured["sync_key"], cursor.hex())

    def test_frame_and_declared_limits_reject_before_decryption(self):
        normal = synthetic_frame(b"synthetic")
        cases = [synthetic_frame(b"synthetic", raw_len=LIMIT + 1),
                 synthetic_frame(b"synthetic", comp_len=LIMIT + 1),
                 normal + b"\x00" * LIMIT]
        for frame in cases:
            with self.subTest(length=len(frame)), mock.patch.object(wire.aes, "cbc_decrypt", side_effect=AssertionError("decrypted before rejecting length")):
                with self.assertRaises(wire.ProtocolError):
                    wire.parse_frame(frame)

    def test_valid_output_at_limit_and_forged_small_length_use_bounded_inflate(self):
        plaintext = b"A" * LIMIT
        self.assertEqual(wire.parse_frame(synthetic_frame(plaintext))[1], plaintext)
        malicious = synthetic_frame(plaintext + b"A", raw_len=1)
        with mock.patch.object(wire.zlib, "decompress", side_effect=AssertionError("unbounded decompression")):
            with self.assertRaises(wire.ProtocolError):
                wire.parse_frame(malicious)

    def test_bad_frame_lengths_headers_and_compressed_streams_are_protocol_errors(self):
        normal = synthetic_frame(b"synthetic")
        invalid = [b"\x00" * 20, normal[:28], struct.pack(">I", len(normal) + 1) + normal[4:],
                   normal[:17] + b"\xfc" + normal[18:]]
        for frame in invalid:
            with self.subTest(length=len(frame)), self.assertRaises(wire.ProtocolError):
                wire.parse_frame(frame)
        data = b"not zlib"
        # Keep the actual encrypted-body length consistent while corrupting only zlib data.
        bad_stream = synthetic_frame(data, compressed=False)
        bad_stream = bad_stream[:17] + bytes([bad_stream[17] | 1]) + bad_stream[18:]
        with self.assertRaises(wire.ProtocolError):
            wire.parse_frame(bad_stream)
        truncated = zlib.compress(b"synthetic", 9)[:-1]
        with mock.patch.object(wire.aes, "cbc_decrypt", return_value=truncated):
            with self.assertRaises(wire.ProtocolError):
                wire.decode_body(b"0" * 16, True)

    def test_compressed_stream_rejects_trailing_bytes(self):
        payload = b"synthetic protocol body"
        compressed = zlib.compress(payload, 9) + b"JUNK"
        with self.assertRaises(wire.ProtocolError):
            wire.parse_frame(synthetic_frame(payload, compressed_data=compressed))

        connection = wire.Longlink(wire.Session(42, b"x" * 15))
        with mock.patch.object(connection, "_recv_exact", return_value=struct.pack(">I", LIMIT + 1)) as receive:
            with self.assertRaises(wire.ProtocolError):
                connection.recv_frame()
            self.assertEqual(receive.call_count, 1)

    def test_receive_rejects_oversized_frame_before_reading_body(self):
        connection = wire.Longlink(wire.Session(42, b"x" * 15))
        with mock.patch.object(connection, "_recv_exact", return_value=struct.pack(">I", LIMIT + 1)) as receive:
            with self.assertRaises(wire.ProtocolError):
                connection.recv_frame()
            self.assertEqual(receive.call_count, 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
