import { Fragment, type ReactNode } from "react";
import { type MdBlock, type MdInline, parseBlocks, parseInline } from "../lib/markdown.ts";
import { MaskedText } from "./Bits.tsx";

function InlineParts({ parts }: { parts: MdInline[] }): ReactNode {
  return parts.map((part, i) => {
    const key = `${part.type}-${i}`;
    if (part.type === "br") return <br key={key} />;
    if (part.type === "text") return <MaskedText key={key} text={part.text} />;
    if (part.type === "code")
      return (
        <code key={key}>
          <MaskedText text={part.text} />
        </code>
      );
    const Tag = part.type;
    return (
      <Tag key={key}>
        <InlineParts parts={part.children} />
      </Tag>
    );
  });
}

function Inline({ text }: { text: string }) {
  return <InlineParts parts={parseInline(text)} />;
}

function Table({ block }: { block: Extract<MdBlock, { type: "table" }> }) {
  // A first column without a title names the rows.
  const rowHeads = !block.head[0];
  return (
    <table>
      <thead>
        <tr>
          {block.head.map((cell, i) =>
            cell ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: columns of one immutable table
              <th key={i} scope="col" data-align={block.align[i]}>
                <Inline text={cell} />
              </th>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: columns of one immutable table
              <td key={i} />
            ),
          )}
        </tr>
      </thead>
      <tbody>
        {block.rows.map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows of one immutable table
          <tr key={i}>
            {row.map((cell, j) => {
              const Cell = j === 0 && rowHeads && cell ? "th" : "td";
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: columns of one immutable table
                <Cell key={j} scope={Cell === "th" ? "row" : undefined} data-align={block.align[j]}>
                  <Inline text={cell} />
                </Cell>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Blocks({ blocks }: { blocks: MdBlock[] }): ReactNode {
  return blocks.map((block, i) => {
    const key = `${block.type}-${i}`;
    switch (block.type) {
      case "h":
        return (
          <p key={key} className="md-h">
            <strong>
              <Inline text={block.text} />
            </strong>
          </p>
        );
      case "code":
        return (
          <pre key={key}>
            <MaskedText text={block.text} />
          </pre>
        );
      case "table":
        return <Table key={key} block={block} />;
      case "hr":
        return <hr key={key} />;
      case "quote":
        return (
          <blockquote key={key}>
            <Blocks blocks={block.blocks} />
          </blockquote>
        );
      case "ul":
      case "ol": {
        const items = block.items.map((item, j) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: list items of one immutable answer
          <li key={j}>
            <Inline text={item.text} />
            <Blocks blocks={item.blocks} />
          </li>
        ));
        return block.type === "ul" ? (
          <ul key={key}>{items}</ul>
        ) : (
          <ol key={key} start={block.start}>
            {items}
          </ol>
        );
      }
      default:
        return (
          <p key={key}>
            {block.lines.map((line, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines of one immutable paragraph
              <Fragment key={j}>
                {j > 0 && <br />}
                <Inline text={line} />
              </Fragment>
            ))}
          </p>
        );
    }
  });
}

/** Renders an AI answer's Markdown as plain React elements; headings become bold paragraphs so they stay out of the page outline. */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <Blocks blocks={parseBlocks(text)} />
    </div>
  );
}
