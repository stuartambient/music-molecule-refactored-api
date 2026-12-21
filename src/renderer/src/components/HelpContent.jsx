export default function HelpContent({ help }) {
  return (
    <>
      {help.paragraphs.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {help.sections?.map(({ title, text }) => (
        <section className="help-topic-section" key={title}>
          <h3>{title}</h3>
          <p>{text}</p>
        </section>
      ))}
    </>
  );
}
