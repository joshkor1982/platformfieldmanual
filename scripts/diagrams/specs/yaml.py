"""YAML: the parser, not the author, decides the type of a plain scalar; quotes take the decision away."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How a parser types the value yes. The plain line answer: yes goes to two kinds of parser. "
        "A YAML 1.1 parser, such as PyYAML, kubectl or Helm, matches yes against its boolean pattern "
        "and produces the boolean true, so a field that expects a string, such as a ConfigMap value, fails. "
        "A YAML 1.2 core schema parser, such as ruamel.yaml, has no such pattern and produces the string yes. "
        "The quoted line answer: \"yes\" skips the type patterns in every parser and always produces the string yes."),
        cell_w=190, cell_h=96, top=34)
    W = 0.76
    f.lane(0, "Plain value", rows=2)
    f.lane(2, "Quoted value")
    f.card("plain", 0, 0.5, "You write", "answer: yes", style="neutral", w=W)
    f.card("p11", 1, 0, "YAML 1.1 parser", "PyYAML, kubectl", w=W)
    f.card("p12", 1, 1, "YAML 1.2 parser", "ruamel.yaml", w=W)
    f.card("b11", 2, 0, "Boolean true", "string field fails", style="bad", w=W)
    f.card("s12", 2, 1, "String yes", "yes is not a bool", w=W)
    f.card("quoted", 0, 2, "You write", 'answer: "yes"', style="accent", w=W)
    f.card("pany", 1, 2, "Any parser", "no type guess", style="accent", w=W)
    f.card("sq", 2, 2, "String yes", "in every tool", style="accent", w=W)
    f.arrow("plain", "p11", "", route="v")
    f.arrow("plain", "p12", "", route="v")
    f.arrow("p11", "b11", "", style="bad")
    f.arrow("p12", "s12", "")
    f.arrow("quoted", "pany", "", style="flow_acc")
    f.arrow("pany", "sq", "", style="flow_acc")
    f.legend("accent", "quoted: one type everywhere")
    f.legend("bad", "a type you did not mean")
    return f
