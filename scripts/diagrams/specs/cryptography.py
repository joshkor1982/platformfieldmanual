"""Cryptography: hybrid encryption, one file encrypted to one recipient the way age does it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Hybrid encryption of one file, the way age does it. The sender generates a fresh random "
        "16-byte file key and derives a 32-byte payload key from it with HKDF. 1: the sender "
        "encrypts the file with the payload key using ChaCha20-Poly1305, an AEAD cipher, which "
        "produces ciphertext with an authentication tag. 2: the sender wraps the file key to the "
        "recipient's public key. 3: two things cross the wire: the wrapped file key in the file "
        "header, and the ciphertext with its tag in the file body. The file key itself never "
        "travels. 4: the recipient unwraps the file key with their private key. 5: from the same "
        "file key, the recipient derives the payload key, decrypts the body and checks the tag; a "
        "changed file fails the check and is rejected."),
        cell_w=194, cell_h=100, top=34)
    f.lane(0, "Sender")
    f.lane(1, "On the wire")
    f.lane(2, "Recipient")
    f.card("wrap", 0, 0, "Wrap the file key", "to recipient pub key")
    f.card("key", 1, 0, "Fresh file key", "random, 16 bytes")
    f.card("enc", 2, 0, "Encrypt the file", "32-byte HKDF key", style="accent")
    f.card("hdr", 0, 1, "Wrapped file key", "file header")
    f.card("body", 2, 1, "Ciphertext + tag", "file body", style="accent")
    f.card("unwrap", 0, 2, "Unwrap the file key", "with private key")
    f.card("same", 1, 2, "Same file key", "recovered, 16 bytes")
    f.card("dec", 2, 2, "Decrypt and verify", "bad tag: rejected", style="accent")
    f.arrow("key", "enc", "1", style="flow_acc")
    f.arrow("key", "wrap", "2")
    f.arrow("wrap", "hdr", "3")
    f.arrow("enc", "body", "3", style="flow_acc")
    f.arrow("hdr", "unwrap", "4")
    f.arrow("unwrap", "same", "")
    f.arrow("same", "dec", "5", style="flow_acc")
    f.arrow("body", "dec", "", style="flow_acc")
    f.note(1.5, 1.28, "the file key itself", anchor="middle")
    f.note(1.5, 1.44, "never crosses the wire", anchor="middle")
    f.legend("accent", "the data, under a fast symmetric cipher")
    f.legend("flow", "the file key, wrapped with a public key")
    return f
