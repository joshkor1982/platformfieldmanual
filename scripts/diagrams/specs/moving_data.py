"""Moving Data: how rsync's delta transfer sends only the blocks that changed."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "rsync delta transfer of one changed file. The receiver already holds an old copy "
        "made of blocks A, B, C and D; the sender has a new version A, B, X, D. "
        "1: the receiver splits its old copy into blocks and computes a checksum of each block. "
        "2: those block checksums cross the link to the sender. "
        "3: the sender slides a rolling checksum through the new version, byte by byte, and finds "
        "blocks A, B and D, which the receiver already has. "
        "4: only a short delta crosses the link: copy A, B and D from the old copy, plus the "
        "literal bytes of X. 5: the receiver builds the new copy from its own old blocks and those "
        "new bytes, then checks a whole-file checksum."),
        cell_w=196, cell_h=104, top=34)
    f.lane(0, "Sender")
    f.lane(1, "On the link")
    f.lane(2, "Receiver")
    f.card("new", 0, 0, "New version", "blocks A B X D", w=0.86)
    f.card("roll", 1, 0, "Rolling checksum", "finds A B D, not X", style="accent", w=0.86)
    f.card("sums", 0, 1, "Block checksums", "one per block", w=0.86)
    f.card("delta", 2, 1, "Delta", "copy A B D + bytes of X", style="accent", w=0.86)
    f.card("old", 0, 2, "Old copy", "blocks A B C D", w=0.86)
    f.card("out", 2, 2, "New copy", "A B X D, checksum ok", style="accent", w=0.86)
    f.arrow("old", "sums", "1")
    f.arrow("sums", "roll", "2", route="h")
    f.arrow("new", "roll", "3")
    f.arrow("roll", "delta", "4", style="flow_acc", route="h")
    f.arrow("delta", "out", "5", style="flow_acc")
    f.arrow("old", "out", "reuses A B D", style="dashed")
    f.legend("accent", "the delta path: only X crosses the link")
    f.legend("flow", "a step, in order")
    return f
