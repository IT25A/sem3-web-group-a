import { n as ExternalTokenizer, r as LRParser, t as ContextTracker } from "./dist-B3RCxhD2.js";
import { D as foldNodeProp, I as indentNodeProp, T as foldInside, i as LRLanguage, nt as styleTags, rt as tags, s as LanguageSupport, v as delimitedIndent } from "./dist-4hd_y4E6.js";
// node_modules/@lezer/yaml/dist/index.js
var blockEnd = 67;
var eof = 68;
var DirectiveEnd = 1;
var DocEnd = 2;
var sequenceStartMark = 3;
var sequenceContinueMark = 4;
var explicitMapStartMark = 5;
var explicitMapContinueMark = 6;
var flowMapMark = 7;
var mapStartMark = 69;
var mapContinueMark = 70;
var Literal = 8;
var QuotedLiteral = 9;
var Anchor = 10;
var Alias = 11;
var Tag = 12;
var BlockLiteralContent = 13;
var BoolLiteral = 14;
var IntLiteral = 15;
var FloatLiteral = 16;
var NullLiteral = 17;
var BracketL = 23;
var FlowSequence = 24;
var Colon = 33;
var BraceL = 37;
var FlowMapping = 38;
var BlockLiteralHeader = 51;
var Dialect_coreSchema = 0;
var type_Top = 0;
var type_Seq = 1;
var type_Map = 2;
var type_Flow = 3;
var type_Lit = 4;
var Context = class {
	constructor(parent, depth, type) {
		this.parent = parent;
		this.depth = depth;
		this.type = type;
		this.hash = (parent ? parent.hash + parent.hash << 8 : 0) + depth + (depth << 4) + type;
	}
};
Context.top = new Context(null, -1, type_Top);
function findColumn(input, pos) {
	for (let col = 0, p = pos - input.pos - 1;; p--, col++) {
		let ch = input.peek(p);
		if (isBreakSpace(ch) || ch == -1) return col;
	}
}
function isNonBreakSpace(ch) {
	return ch == 32 || ch == 9;
}
function isBreakSpace(ch) {
	return ch == 10 || ch == 13;
}
function isSpace(ch) {
	return isNonBreakSpace(ch) || isBreakSpace(ch);
}
function isSep(ch) {
	return ch < 0 || isSpace(ch);
}
var indentation = new ContextTracker({
	start: Context.top,
	reduce(context, term) {
		return context.type == type_Flow && (term == FlowSequence || term == FlowMapping) ? context.parent : context;
	},
	shift(context, term, stack, input) {
		if (term == sequenceStartMark) return new Context(context, findColumn(input, input.pos), type_Seq);
		if (term == mapStartMark || term == explicitMapStartMark) return new Context(context, findColumn(input, input.pos), type_Map);
		if (term == blockEnd) return context.parent;
		if (term == BracketL || term == BraceL) return new Context(context, 0, type_Flow);
		if (term == BlockLiteralContent && context.type == type_Lit) return context.parent;
		if (term == BlockLiteralHeader) {
			let indent = /[1-9]/.exec(input.read(input.pos, stack.pos));
			if (indent) return new Context(context, context.depth + +indent[0], type_Lit);
		}
		return context;
	},
	hash(context) {
		return context.hash;
	}
});
function three(input, ch, off = 0) {
	return input.peek(off) == ch && input.peek(off + 1) == ch && input.peek(off + 2) == ch && isSep(input.peek(off + 3));
}
var newlines = new ExternalTokenizer((input, stack) => {
	if (input.next == -1 && stack.canShift(eof)) return input.acceptToken(eof);
	let prev = input.peek(-1);
	if ((isBreakSpace(prev) || prev < 0) && stack.context.type != type_Flow) {
		if (three(input, 45)) {
			if (stack.canShift(blockEnd)) input.acceptToken(blockEnd);
			else return input.acceptToken(DirectiveEnd, 3);
		}
		if (three(input, 46)) {
			if (stack.canShift(blockEnd)) input.acceptToken(blockEnd);
			else return input.acceptToken(DocEnd, 3);
		}
		let depth = 0;
		while (input.next == 32) {
			depth++;
			input.advance();
		}
		if ((depth < stack.context.depth || depth == stack.context.depth && stack.context.type == type_Seq && (input.next != 45 || !isSep(input.peek(1)))) && input.next != -1 && !isBreakSpace(input.next) && input.next != 35) input.acceptToken(blockEnd, -depth);
	}
}, { contextual: true });
var blockMark = new ExternalTokenizer((input, stack) => {
	if (stack.context.type == type_Flow) {
		if (input.next == 63) {
			input.advance();
			if (isSep(input.next)) input.acceptToken(flowMapMark);
		}
		return;
	}
	if (input.next == 45) {
		input.advance();
		if (isSep(input.next)) input.acceptToken(stack.context.type == type_Seq && stack.context.depth == findColumn(input, input.pos - 1) ? sequenceContinueMark : sequenceStartMark);
	} else if (input.next == 63) {
		input.advance();
		if (isSep(input.next)) input.acceptToken(stack.context.type == type_Map && stack.context.depth == findColumn(input, input.pos - 1) ? explicitMapContinueMark : explicitMapStartMark);
	} else {
		let start = input.pos;
		for (;;) if (isNonBreakSpace(input.next)) {
			if (input.pos == start) return;
			input.advance();
		} else if (input.next == 33) readTag(input);
		else if (input.next == 38) readAnchor(input);
		else if (input.next == 42) {
			readAnchor(input);
			break;
		} else if (input.next == 39 || input.next == 34) {
			if (readQuoted(input, true)) break;
			return;
		} else if (input.next == 91 || input.next == 123) {
			if (!scanBrackets(input)) return;
			break;
		} else {
			readPlain(input, true, false, 0);
			break;
		}
		while (isNonBreakSpace(input.next)) input.advance();
		if (input.next == 58) {
			if (input.pos == start && stack.canShift(Colon)) return;
			if (isSep(input.peek(1))) input.acceptTokenTo(stack.context.type == type_Map && stack.context.depth == findColumn(input, start) ? mapContinueMark : mapStartMark, start);
		}
	}
}, { contextual: true });
function uriChar(ch) {
	return ch > 32 && ch < 127 && ch != 34 && ch != 37 && ch != 44 && ch != 60 && ch != 62 && ch != 92 && ch != 94 && ch != 96 && ch != 123 && ch != 124 && ch != 125;
}
function hexChar(ch) {
	return ch >= 48 && ch <= 57 || ch >= 97 && ch <= 102 || ch >= 65 && ch <= 70;
}
function readUriChar(input, quoted) {
	if (input.next == 37) {
		input.advance();
		if (hexChar(input.next)) input.advance();
		if (hexChar(input.next)) input.advance();
		return true;
	} else if (uriChar(input.next) || quoted && input.next == 44) {
		input.advance();
		return true;
	}
	return false;
}
function readTag(input) {
	input.advance();
	if (input.next == 60) {
		input.advance();
		for (;;) if (!readUriChar(input, true)) {
			if (input.next == 62) input.advance();
			break;
		}
	} else while (readUriChar(input, false));
}
function readAnchor(input) {
	input.advance();
	while (!isSep(input.next) && charTag(input.next) != "f") input.advance();
}
function readQuoted(input, scan) {
	let quote = input.next, lineBreak = false, start = input.pos;
	input.advance();
	for (;;) {
		let ch = input.next;
		if (ch < 0) break;
		input.advance();
		if (ch == quote) {
			if (ch == 39) {
				if (input.next == 39) input.advance();
				else break;
			} else break;
		} else if (ch == 92 && quote == 34) {
			if (input.next >= 0) input.advance();
		} else if (isBreakSpace(ch)) {
			if (scan) return false;
			lineBreak = true;
		} else if (scan && input.pos >= start + 1024) return false;
	}
	return !lineBreak;
}
function scanBrackets(input) {
	for (let stack = [], end = input.pos + 1024;;) if (input.next == 91 || input.next == 123) {
		stack.push(input.next);
		input.advance();
	} else if (input.next == 39 || input.next == 34) {
		if (!readQuoted(input, true)) return false;
	} else if (input.next == 93 || input.next == 125) {
		if (stack[stack.length - 1] != input.next - 2) return false;
		stack.pop();
		input.advance();
		if (!stack.length) return true;
	} else if (input.next < 0 || input.pos > end || isBreakSpace(input.next)) return false;
	else input.advance();
}
var charTable = "iiisiiissisfissssssssssssisssiiissssssssssssssssssssssssssfsfssissssssssssssssssssssssssssfif";
function charTag(ch) {
	if (ch < 33) return "u";
	if (ch > 125) return "s";
	return charTable[ch - 33];
}
function isSafe(ch, inFlow) {
	let tag = charTag(ch);
	return tag != "u" && !(inFlow && tag == "f");
}
function readPlain(input, scan, inFlow, indent) {
	if (charTag(input.next) == "s" || (input.next == 63 || input.next == 58 || input.next == 45) && isSafe(input.peek(1), inFlow)) input.advance();
	else return false;
	let start = input.pos;
	for (;;) {
		let next = input.next, off = 0, lineIndent = indent + 1;
		while (isSpace(next)) {
			if (isBreakSpace(next)) {
				if (scan) return false;
				lineIndent = 0;
			} else lineIndent++;
			next = input.peek(++off);
		}
		if (!(next >= 0 && (next == 58 ? isSafe(input.peek(off + 1), inFlow) : next == 35 ? input.peek(off - 1) != 32 : isSafe(next, inFlow))) || !inFlow && lineIndent <= indent || lineIndent == 0 && !inFlow && (three(input, 45, off) || three(input, 46, off))) break;
		if (scan && charTag(next) == "f") return false;
		for (let i = off; i >= 0; i--) input.advance();
		if (scan && input.pos > start + 1024) return false;
	}
	return true;
}
var literals = new ExternalTokenizer((input, stack) => {
	if (input.next == 33) {
		readTag(input);
		input.acceptToken(Tag);
	} else if (input.next == 38 || input.next == 42) {
		let token = input.next == 38 ? Anchor : Alias;
		readAnchor(input);
		input.acceptToken(token);
	} else if (input.next == 39 || input.next == 34) {
		readQuoted(input, false);
		input.acceptToken(QuotedLiteral);
	} else if (readPlain(input, false, stack.context.type == type_Flow, stack.context.depth)) input.acceptToken(Literal);
});
var blockLiteral = new ExternalTokenizer((input, stack) => {
	let indent = stack.context.type == type_Lit ? stack.context.depth : -1, upto = input.pos;
	scan: for (;;) {
		let depth = 0, next = input.next;
		while (next == 32) next = input.peek(++depth);
		if (!depth && (three(input, 45, depth) || three(input, 46, depth))) break;
		if (!isBreakSpace(next)) {
			if (indent < 0) indent = Math.max(stack.context.depth + 1, depth);
			if (depth < indent) break;
		}
		for (;;) {
			if (input.next < 0) break scan;
			let isBreak = isBreakSpace(input.next);
			input.advance();
			if (isBreak) continue scan;
			upto = input.pos;
		}
	}
	input.acceptTokenTo(BlockLiteralContent, upto);
});
function resolveTag(lit, stack) {
	if (!stack.dialectEnabled(Dialect_coreSchema)) return -1;
	if (/^(?:null|Null|NULL|~)$/.test(lit)) return NullLiteral;
	if (/^(?:true|True|TRUE|false|False|FALSE)$/.test(lit)) return BoolLiteral;
	if (/^([-+]?\d+|0o[0-7]+|0x[\da-fA-F]+)$/.test(lit)) return IntLiteral;
	if (/^([-+]?(\.\d+|\d+(\.\d*)?)([eE][-+]?\d+)?|\.inf|\.Inf|\.INF|\.nan|\.NaN|\.NAN)$/.test(lit)) return FloatLiteral;
	return -1;
}
var yamlHighlighting = styleTags({
	DirectiveName: tags.keyword,
	DirectiveContent: tags.attributeValue,
	"DirectiveEnd DocEnd": tags.meta,
	QuotedLiteral: tags.string,
	BlockLiteralHeader: tags.special(tags.string),
	BlockLiteralContent: tags.content,
	Literal: tags.content,
	BoolLiteral: tags.bool,
	IntLiteral: tags.integer,
	FloatLiteral: tags.float,
	NullLiteral: tags.null,
	"Key/Literal Key/QuotedLiteral": tags.definition(tags.propertyName),
	"Anchor Alias": tags.labelName,
	Tag: tags.typeName,
	Comment: tags.lineComment,
	": , -": tags.separator,
	"?": tags.punctuation,
	"[ ]": tags.squareBracket,
	"{ }": tags.brace
});
var parser$1 = LRParser.deserialize({
	version: 14,
	states: "5lQ!gQgOOO#iQfO'#CtO$kQfO'#DSOOQR'#Dz'#DzO%sQgO'#DVO&uQdO'#DYO&|QgO'#DYO'aOaO'#D`OOQR'#Dy'#DyO(gQgO'#DbO)^QgO'#DdOOQR'#Dx'#DxO*TOqO'#DfOOQP'#Dn'#DnO*fQaO'#CqO*tQgO'#CqOOQP'#Cq'#CqQ+UQaOOQ+aQgOOQ]QgOOO,VQdO'#CvO,jQdO'#CxOOQO'#D{'#D{O,}Q`O'#C|O-YQdO'#C{O-dQ`O'#C{OOQO'#Cz'#CzO-iQdO'#CzOOQO'#Cu'#CuO-vQ`O,59`O.OQfO,59`OOQR,59`,59`OOQO'#C|'#C|O.VQ`O'#DTO.bQdO'#DTOOQO'#D|'#D|O.lQdO'#D|O.yQ`O,59nO/RQfO,59nOOQR,59n,59nOOQR'#DW'#DWO/YQcO,59qO/eQgO'#DZO/uQ`O'#DZO/zQcO,59tOOQR'#D]'#D]O$rQfO'#D[O0YQcO'#D[OOQR,59z,59zO0kOWO,59zO0pOaO,59zO0xOaO,59zO1TQgO'#DcOOQR,59|,59|O1wQgO'#DeOOQR,5:O,5:OOOQP,5:Q,5:QO2kOaO,5:QO2sOaO,5:QO3ROqO,5:QOOQP-E7l-E7lO3aQgO,59]OOQP,59],59]O3qQaO'#DiO4PQgO'#DiO4aQgO'#DoOOQP'#Do'#DoQ+UQaOOO4qQdO'#CwOOQO,59b,59bO5RQdO'#CyOOQO,59d,59dOOQO,59g,59gO5cQdO,59gO5mQdO'#DOO5wQ`O'#DOOOQO,59f,59fOOQU,5:U,5:UOOQR1G.z1G.zO5|Q`O1G.zOOQU-E7h-E7hO6UQdO,59oOOQO,59o,59oO6`QdO'#DUO6jQ`O'#DUOOQO,5:h,5:hOOQU,5:V,5:VOOQR1G/Y1G/YO6oQ`O1G/YOOQU-E7i-E7iO6wQgO'#DlO7UQcO1G/]OOQR1G/]1G/]OOQR,59u,59uO7aQgO,59uO7qQdO'#DmO7xQgO'#DmO8]QcO1G/`OOQR1G/`1G/`OOQR,59v,59vO$rQfO,59vOOQR1G/f1G/fO8kOWO1G/fO8pOaO1G/fOOQR,59},59}OOQR,5:P,5:POOQP1G/l1G/lO8xOaO1G/lO9QOaO1G/lO9]OaO1G/lOOQP1G.w1G.wO9kQgO,5:TOOQP,5:T,5:TOOQP,5:Z,5:ZOOQP-E7m-E7mOOQO,59c,59cOOQO,59e,59eOOQO1G/R1G/ROOQO,59j,59jO9{QdO,59jOOQR7+$f7+$fP-yQ`O'#DjOOQO1G/Z1G/ZOOQO,59p,59pO:VQdO,59pOOQR7+$t7+$tP:aQ`O'#DkOOQR'#DX'#DXOOQR,5:W,5:WOOQR-E7j-E7jOOQR7+$w7+$wOOQR1G/a1G/aO:fQgO'#D^O:vQ`O'#D^OOQR,5:X,5:XO$rQfO'#D_O:{QcO'#D_OOQR-E7k-E7kOOQR7+$z7+$zOOQR1G/b1G/bOOQR7+%Q7+%QO;^OWO7+%QOOQP7+%W7+%WO;cOaO7+%WO;kOaO7+%WOOQP1G/o1G/oOOQO1G/U1G/UOOQO1G/[1G/[OOQR,59x,59xO;vQgO,59xOOQR,59y,59yO$rQfO,59yOOQR<<Hl<<HlOOQP<<Hr<<HrO<WOaO<<HrOOQR1G/d1G/dOOQR1G/e1G/eOOQPAN>^AN>^",
	stateData: "<`~O!jOS!kOSbOS~OP_OQbORSOTUOWROXROYYOZZO[XO^RO_RO`ROaROgPOuQO!TVO!Z[O!gTO~OdcO~P]OVkOWROXROYeOZfO[dO^RO_RO`ROaROgPOqhOuQO~OfoO~P!nOVtOWROXROYeOZfO[dO^RO_RO`ROaROgPOqrOuQO~OtwO~P#pORSOTUOWROXROYYOZZO[XO^RO_RO`ROaROgPOuQO!TVO!gTO~OSzP!ezP!fzP~P$rOWROXROYeOZfO[dO^RO_RO`ROaROgPOuQO~OqzO~P&QOq!OOU!OP!e!OP!f!OP!h!OP~P$rOb!SO!f!QO!j!TO!k!RO~ORSOTUOWROXRO^RO_RO`ROaROgPOuQO!TVO!gTO~OY!UOP!UXQ!UX!Z!UX!d!UXS!UX!e!UX!f!UXU!UXq!UX!h!UX~P'oO[!WOP!WXQ!WX!Z!WX!d!WXS!WX!e!WX!f!WXU!WXq!WX!h!WX~P'oOb!ZO![![O!f!YO!j!]O!k!YO~OP!_O!Z[OQeX!deX~OPeXQeX!ZeX!deX~P$rOP!bOQ!cO!Z[O~OP_O!Z[O~P$rOWROXRO^RO_RO`ROaROgPOuQO~OY!fOfjXqjXsjXtjX~P+kO[!hOflXqlXslXtlX~P+kOfiXqpXsiX~OfoXsoX~P&QOq!kO~Oq!lOfrPsrP~P&QOf!pOs!oO~Of!pO~P!nOq!sOswXtwX~OswXtwX~P&QOq!uOsxPtxP~P&QOs!xOt!yO~Ot!yO~P#pOS!|O!e#OO!f#OO~OU}X!e}X!f}X!h}X~P$rOq#QO~OU#SO!e#UO!f#UO!h#RO~Oq#WOU!OX!e!OX!f!OX!h!OX~O]#XO~O!f#XO!k#YO~Ob#ZO!f#XO!k#YO~OP!VXQ!VX!Z!VX!d!VXS!VX!e!VX!f!VXU!VXq!VX!h!VX~P'oOP!XXQ!XX!Z!XX!d!XXS!XX!e!XX!f!XXU!XXq!XX!h!XX~P'oO!f#^O!k#^O~Ob#_O!f#^O!j#`O!k#^O~Ob#_O![#aO!f#^O!k#^O~OPeaQea!Zea!dea~P$rOP#cO!Z[OQ!]X!d!]X~OP!]XQ!]X!Z!]X!d!]X~P$rOP_O!Z[OQ!cX!d!cX~P$rOfkXqkXskXtkX~P+kOfmXqmXsmXtmX~P+kOfoasoa~P&QOfrXsrX~P&QOq#kO~Of#lOs!oO~Oswatwa~P&QOsxXtxX~P&QOq#pO~Os!xOt#qO~OS{P!e{P!f{P~P$rOS!|O!e#vO!f#vO~OU}a!e}a!f}a!h}a~P$rOq#xO~P&QOq#{OU!RP!e!RP!f!RP!h!RP~P$rOU#SO!e$OO!f$OO!h#RO~O]$QO~O!f$QO!k$RO~O!f$SO!k$SO~Ob$TO!f$SO!k$SO~Ob$TO!f$SO!j$UO!k$SO~OP!]aQ!]a!Z!]a!d!]a~P$rOfrasra~P&QOsxatxa~P&QOs!xO~OU!QX!e!QX!f!QX!h!QX~P$rOq$ZO~Oq$]OU!RX!e!RX!f!RX!h!RX~O]$^O~O!f$_O!k$_O~Ob$`O!f$_O!k$_O~OU!Qa!e!Qa!f!Qa!h!Qa~P$rO!f$cO!k$cO~O",
	goto: ",a!qPPPPPPPPPPPPPPPPPPPPP!rPP!z#z$Q$d$Q$g$j$n$rP%ZPPP!z%^%b%e&P&S%e&V&Y&]&c&f%eP&i'P&i'S'VPP'a'e'k'q'w'}(]PPPPPPPP(c)i*]+g,ZUaObcR#e!c!{ROPQSTUXY_bcdehknrtvz!O!U!W!_!b!c!f!h!k!l!s!u!|#Q#R#S#W#c#k#p#x#{$Z$]QmPR!qnqfPQThknrtv!k!l!s!u#R#k#pR!gdR!ieTlPnTjPnSiPnSqQvQ{TQ!mkQ!trQ!vtR#y#RR!nkTsQvR!wt!RWOSUXY_bcz!O!U!W!_!b!c!|#Q#S#W#c#x#{$Z$]RySR#t!|R|TR|UQ!PUR#|#SR#z#RR#z#SyZOSU_bcz!O!_!b!c!|#Q#S#W#c#x#{$Z$]R!VXR!XYa]O^abc!a!c!eT!da!eQnPR!rnQvQR!{vQ!}yR#u!}Q#T|R#}#TW^Obc!cS!^^!aT!aa!eQ!eaR#f!eW`Obc!cQxSS}U#SQ!`_Q#PzQ#V!OQ#b!_Q#d!bQ#s!|Q#w#QQ$P#WQ$V#cQ$Y#xQ$[#{Q$a$ZR$b$]xZOSU_bcz!O!_!b!c!|#Q#S#W#c#x#{$Z$]Q!VXQ!XYQ#[!UR#]!W!QWOSUXY_bcz!O!U!W!_!b!c!|#Q#S#W#c#x#{$Z$]pfPQThknrtv!k!l!s!u#R#k#pQ!gdQ!ieQ#g!fR#h!hSgPn^pQTkrtv#RQ!jhQ#i!kQ#j!lQ#n!sQ#o!uQ$W#kR$X#pQuQR!zv",
	nodeNames: "⚠ DirectiveEnd DocEnd - - ? ? ? Literal QuotedLiteral Anchor Alias Tag BlockLiteralContent BoolLiteral IntLiteral FloatLiteral NullLiteral Comment Stream BOM Document ] [ FlowSequence Item Tagged Anchored Anchored Tagged FlowMapping Pair Key : Pair , } { FlowMapping Pair Pair BlockSequence Item Item BlockMapping Pair Pair Key Pair Pair BlockLiteral BlockLiteralHeader Tagged Anchored Anchored Tagged Directive DirectiveName DirectiveContent Document",
	maxTerm: 78,
	context: indentation,
	nodeProps: [
		[
			"isolate",
			-3,
			8,
			9,
			18,
			""
		],
		[
			"openedBy",
			22,
			"[",
			36,
			"{"
		],
		[
			"closedBy",
			23,
			"]",
			37,
			"}"
		]
	],
	propSources: [yamlHighlighting],
	skippedNodes: [0],
	repeatNodeCount: 6,
	tokenData: "-Y~RnOX#PXY$QYZ$]Z]#P]^$]^p#Ppq$Qqs#Pst$btu#Puv$yv|#P|}&e}![#P![!]'O!]!`#P!`!a'i!a!}#P!}#O*g#O#P#P#P#Q+Q#Q#o#P#o#p+k#p#q'i#q#r,U#r;'S#P;'S;=`#z<%l?HT#P?HT?HU,o?HUO#PQ#UU![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PQ#kTOY#PZs#Pt;'S#P;'S;=`#z<%lO#PQ#}P;=`<%l#P~$VQ!j~XY$Qpq$Q~$bO!k~~$gSb~OY$bZ;'S$b;'S;=`$s<%lO$b~$vP;=`<%l$bR%OX![QOX%kXY#PZ]%k]^#P^p%kpq#hq;'S%k;'S;=`&_<%lO%kR%rX![Q!ZPOX%kXY#PZ]%k]^#P^p%kpq#hq;'S%k;'S;=`&_<%lO%kR&bP;=`<%l%kR&lUsP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PR'VUqP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PR'p[!TP![QOY#PZp#Ppq#hq{#P{|(f|}#P}!O(f!O!R#P!R![)p![;'S#P;'S;=`#z<%lO#PR(mW!TP![QOY#PZp#Ppq#hq!R#P!R![)V![;'S#P;'S;=`#z<%lO#PR)^U!TP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PR)wY!TP![QOY#PZp#Ppq#hq{#P{|)V|}#P}!O)V!O;'S#P;'S;=`#z<%lO#PR*nUgP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PR+XUfP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PR+rUuP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PR,]UtP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#PR,vUdP![QOY#PZp#Ppq#hq;'S#P;'S;=`#z<%lO#P",
	tokenizers: [
		newlines,
		blockMark,
		literals,
		blockLiteral,
		0,
		1
	],
	topRules: { "Stream": [0, 19] },
	dialects: { coreSchema: 0 },
	specialized: [{
		term: 8,
		get: (value, stack) => resolveTag(value, stack) << 1,
		external: resolveTag
	}],
	tokenPrec: 0
});
/**
A language provider based on the [Lezer YAML
parser](https://code.haverbeke.berlin/lezer/yaml), extended with
highlighting and indentation information.
*/
var yamlLanguage = /*@__PURE__*/ LRLanguage.define({
	name: "yaml",
	parser: /*@__PURE__*/ parser$1.configure({
		dialect: "coreSchema",
		props: [/*@__PURE__*/ indentNodeProp.add({
			Stream: (cx) => {
				for (let before = cx.node.resolve(cx.pos, -1); before && before.to >= cx.pos; before = before.parent) {
					if (before.name == "BlockLiteralContent" && before.from < before.to) return cx.baseIndentFor(before);
					if (before.name == "BlockLiteral") return cx.baseIndentFor(before) + cx.unit;
					if (before.name == "BlockSequence" || before.name == "BlockMapping") return cx.column(before.firstChild.from, 1);
					if (before.name == "QuotedLiteral") return null;
					if (before.name == "Literal") {
						let col = cx.column(before.from, 1);
						if (col == cx.lineIndent(before.from, 1)) return col;
						if (before.to > cx.pos) return null;
					}
				}
				return null;
			},
			FlowMapping: /*@__PURE__*/ delimitedIndent({ closing: "}" }),
			FlowSequence: /*@__PURE__*/ delimitedIndent({ closing: "]" })
		}), /*@__PURE__*/ foldNodeProp.add({
			"FlowMapping FlowSequence": foldInside,
			"Item Pair BlockLiteral": (node, state) => ({
				from: state.doc.lineAt(node.from).to,
				to: node.to
			})
		})]
	}),
	languageData: {
		commentTokens: { line: "#" },
		indentOnInput: /^\s*[\]\}]$/
	}
});
/**
Language support for YAML.
*/
function yaml() {
	return new LanguageSupport(yamlLanguage);
}
tags.meta;
export { yaml };
