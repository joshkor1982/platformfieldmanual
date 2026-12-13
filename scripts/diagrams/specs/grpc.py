"""gRPC: one contract generates both sides, and a call travels stub to channel to server."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How one gRPC call works. The greeter.proto file is the contract. The protoc compiler and "
        "its language plugins read it and generate a client stub for the caller and a server "
        "interface that your handler implements. At run time, 1: your code calls SayHello on the "
        "stub like a local function. 2: the stub encodes the request as protobuf and hands it to "
        "the channel. 3: the channel sends it over a long-lived HTTP/2 connection to the gRPC "
        "server on port 50051. 4: the server decodes the request and calls your handler. The reply "
        "travels back the same way."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Client")
    f.lane(1, "Contract")
    f.lane(2, "Server")
    # client side: the call path
    f.card("code", 0, 0, "Your code", "calls SayHello", w=0.78)
    f.card("stub", 1, 0, "Client stub", "encodes protobuf", style="accent", w=0.78)
    f.card("chan", 2, 0, "Channel", "reused HTTP/2", style="accent", w=0.78)
    # the contract in the middle generates both sides
    f.card("proto", 0, 1, "greeter.proto", "the contract", w=0.78)
    f.card("protoc", 1, 1, "protoc", "+ Go plugins", w=0.78)
    # server side
    f.card("srv", 2, 2, "gRPC server", "listens on :50051", style="accent", w=0.78)
    f.card("impl", 1, 2, "Your handler", "GreeterServer", w=0.78)
    # build time: the contract generates code for both sides
    f.arrow("proto", "protoc")
    f.arrow("protoc", "stub", "generates")
    f.arrow("protoc", "impl", "generates")
    # run time: one call
    f.arrow("code", "stub", "1", style="flow_acc")
    f.arrow("stub", "chan", "2", style="flow_acc")
    f.arrow("chan", "srv", "3 HTTP/2", style="flow_acc")
    f.arrow("srv", "impl", "4", style="flow_acc")
    f.legend("accent", "gRPC runtime")
    f.legend("flow_acc", "one call, reply returns the same way")
    f.legend("flow", "code generation")
    return f
