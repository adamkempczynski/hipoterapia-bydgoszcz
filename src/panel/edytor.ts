// Pole treści podobne do Worda (ProseMirror), zapisujące Markdown.

import { baseKeymap, chainCommands, setBlockType, toggleMark } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { inputRules, undoInputRule, wrappingInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import {
  defaultMarkdownParser, defaultMarkdownSerializer, MarkdownParser, MarkdownSerializer, schema as schematMd,
} from 'prosemirror-markdown';
import { type Node, type NodeType, Schema } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { type Command, EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

const wezly = schematMd.spec.nodes;
// Nowe i wklejane listy mają być zwarte (bez odstępów między punktami)
const zwarta = (nazwa: string) => {
  const spec = wezly.get(nazwa)!;
  return { ...spec, attrs: { ...spec.attrs, tight: { default: true } }, parseDOM: [{ tag: nazwa === 'bullet_list' ? 'ul' : 'ol' }] };
};
const schemat = new Schema({
  nodes: wezly.update('bullet_list', zwarta('bullet_list')).update('ordered_list', zwarta('ordered_list')),
  marks: schematMd.spec.marks,
});
const { bullet_list, ordered_list, list_item, heading, paragraph, hard_break } = schemat.nodes;
const { strong, em, link } = schemat.marks;

export const parser = new MarkdownParser(schemat, defaultMarkdownParser.tokenizer, defaultMarkdownParser.tokens);
const serializer = new MarkdownSerializer(defaultMarkdownSerializer.nodes, defaultMarkdownSerializer.marks, {
  // „<3” albo „<Jan>” ma zostać zwykłym tekstem, a nie znacznikiem HTML
  escapeExtraCharacters: /<|&(?=#?\w+;)/g,
});

/** Adresy wpisane zwykłym tekstem (www..., https://...) zamienia na odnośniki. */
function podlinkuj(stan: EditorState): Node {
  const tr = stan.tr;
  stan.doc.descendants((wezel, poz) => {
    if (!wezel.isText || link.isInSet(wezel.marks)) return;
    for (const m of wezel.text!.matchAll(/(?:https?:\/\/|www\.)[^\s<>"„”]+[^\s<>"„”.,;:!?)\]}]/g)) {
      const href = m[0].startsWith('www.') ? `https://${m[0]}` : m[0];
      tr.addMark(poz + m.index, poz + m.index + m[0].length, link.create({ href }));
    }
  });
  return tr.doc;
}

export const doMarkdown = (stan: EditorState) => serializer.serialize(podlinkuj(stan)).trim();

/** Porządkuje HTML wklejany z Worda i stron: listy, poziomy śródtytułów, obrazki, puste akapity. */
export function oczyscWklejane(html: string): string {
  const dok = new DOMParser().parseFromString(html, 'text/html');
  dok.querySelectorAll('img, style, script, title, meta').forEach((e) => e.remove());

  // Word zapisuje punkty listy jako zwykłe akapity ze stylem mso-list
  let lista: Element | undefined;
  for (const p of dok.querySelectorAll('p[style*="mso-list"]')) {
    const znak = [...p.querySelectorAll('span')].find((s) => /mso-list:\s*ignore/i.test(s.getAttribute('style') ?? ''));
    const typ = /^\s*(\d+|[a-z])[.)]/i.test(znak?.textContent ?? '') ? 'ol' : 'ul';
    znak?.remove();
    if (!lista || lista.nextElementSibling !== p || lista.localName !== typ) {
      lista = dok.createElement(typ);
      p.before(lista);
    }
    const punkt = dok.createElement('li');
    punkt.append(...p.childNodes);
    lista.append(punkt);
    p.remove();
  }

  for (const h of dok.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    const nowy = dok.createElement(h.localName === 'h1' || h.localName === 'h2' ? 'h2' : 'h3');
    nowy.append(...h.childNodes);
    h.replaceWith(nowy);
  }
  dok.querySelectorAll('p').forEach((p) => {
    if (!p.textContent?.trim()) p.remove();
  });
  return dok.body.innerHTML.replace(/\u00a0|&nbsp;/g, ' ');
}

const wLiscie = (stan: EditorState) => {
  const { $from } = stan.selection;
  for (let g = $from.depth; g > 0; g--) {
    const wezel = $from.node(g);
    if (wezel.type === bullet_list || wezel.type === ordered_list) return { typ: wezel.type, poz: $from.before(g) };
  }
};

const przelaczListe = (typ: NodeType): Command => (stan, dispatch) => {
  const jest = wLiscie(stan);
  if (!jest) return wrapInList(typ)(stan, dispatch);
  if (jest.typ === typ) return liftListItem(list_item)(stan, dispatch);
  dispatch?.(stan.tr.setNodeMarkup(jest.poz, typ));
  return true;
};

const wSrodtytule = (stan: EditorState) => stan.selection.$from.parent.type === heading;
const przelaczSrodtytul: Command = (stan, dispatch) =>
  (wSrodtytule(stan) ? setBlockType(paragraph) : setBlockType(heading, { level: 2 }))(stan, dispatch);

const maZnacznik = (stan: EditorState, znacznik: typeof strong) => {
  const { from, to, empty, $from } = stan.selection;
  return empty
    ? Boolean(znacznik.isInSet(stan.storedMarks ?? $from.marks()))
    : stan.doc.rangeHasMark(from, to, znacznik);
};

const nowyWiersz: Command = (stan, dispatch) => {
  dispatch?.(stan.tr.replaceSelectionWith(hard_break.create()).scrollIntoView());
  return true;
};

const POLECENIA: Record<string, { wykonaj: Command; aktywne?: (stan: EditorState) => boolean }> = {
  cofnij: { wykonaj: undo },
  pogrubienie: { wykonaj: toggleMark(strong), aktywne: (s) => maZnacznik(s, strong) },
  kursywa: { wykonaj: toggleMark(em), aktywne: (s) => maZnacznik(s, em) },
  srodtytul: { wykonaj: przelaczSrodtytul, aktywne: wSrodtytule },
  punkty: { wykonaj: przelaczListe(bullet_list), aktywne: (s) => wLiscie(s)?.typ === bullet_list },
  numery: { wykonaj: przelaczListe(ordered_list), aktywne: (s) => wLiscie(s)?.typ === ordered_list },
};

export interface Edytor {
  /** Treść jako Markdown. */
  markdown(): string;
  pusty(): boolean;
  zamknij(): void;
}

interface Opcje {
  pole: HTMLElement;
  pasek: HTMLElement;
  tresc: string;
  etykieta: string;
  poZmianie(): void;
  /** Obrazki wklejone lub upuszczone w treść. */
  naZdjecia(pliki: File[]): void;
}

export function utworzEdytor({ pole, pasek, tresc, etykieta, poZmianie, naZdjecia }: Opcje): Edytor {
  const poczatek = parser.parse(tresc);
  const przyciski = [...pasek.querySelectorAll<HTMLButtonElement>('[data-polecenie]')];
  const obrazki = (pliki?: FileList | null) => [...(pliki ?? [])].filter((p) => p.type.startsWith('image/'));

  const widok = new EditorView(pole, {
    state: EditorState.create({
      doc: poczatek,
      plugins: [
        inputRules({
          rules: [wrappingInputRule(/^\s*[-•*]\s$/, bullet_list), wrappingInputRule(/^(\d+)\.\s$/, ordered_list, (m) => ({ order: +m[1] }))],
        }),
        history(),
        keymap({
          'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo, 'Mod-b': toggleMark(strong), 'Mod-i': toggleMark(em),
          Backspace: undoInputRule, 'Shift-Enter': nowyWiersz,
          Enter: splitListItem(list_item), Tab: sinkListItem(list_item), 'Shift-Tab': liftListItem(list_item),
        }),
        keymap(baseKeymap),
      ],
    }),
    attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': etykieta, lang: 'pl', spellcheck: 'true' },
    transformPastedHTML: oczyscWklejane,
    handlePaste(_widok, zdarzenie) {
      const dane = zdarzenie.clipboardData;
      const pliki = obrazki(dane?.files);
      // Word dokłada do tekstu jego obrazek - wtedy liczy się tekst
      if (!pliki.length || dane?.getData('text/plain')) return false;
      naZdjecia(pliki);
      return true;
    },
    handleDrop(_widok, zdarzenie) {
      const pliki = obrazki(zdarzenie.dataTransfer?.files);
      if (!pliki.length) return false;
      zdarzenie.preventDefault();
      zdarzenie.stopPropagation();
      naZdjecia(pliki);
      return true;
    },
    dispatchTransaction(tr) {
      widok.updateState(widok.state.apply(tr));
      odswiezPasek();
      if (tr.docChanged) poZmianie();
    },
  });

  function odswiezPasek() {
    for (const p of przyciski) {
      const { wykonaj, aktywne } = POLECENIA[p.dataset.polecenie!];
      if (aktywne) p.setAttribute('aria-pressed', String(aktywne(widok.state)));
      else p.disabled = !wykonaj(widok.state);
    }
  }
  for (const p of przyciski) {
    p.onmousedown = (z) => z.preventDefault(); // nie zabiera kursora z treści
    p.onclick = () => {
      const { wykonaj } = POLECENIA[p.dataset.polecenie!];
      chainCommands(wykonaj)(widok.state, widok.dispatch, widok);
      widok.focus();
    };
  }
  odswiezPasek();

  return {
    // Nietkniętej treści nie przepisujemy, żeby zmiana samego tytułu nie ruszała reszty pliku
    markdown: () => (widok.state.doc.eq(poczatek) ? tresc : doMarkdown(widok.state)),
    pusty: () => !widok.state.doc.textContent.trim(),
    zamknij: () => widok.destroy(),
  };
}
