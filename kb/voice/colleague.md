---
type: Voice Profile
title: Voice — colleague
description: Kriss writes to colleagues in short, practical Norwegian, often with no greeting or sign-off, giving plain instructions and quick status updates.
owner: kriss
tier: personal
status: draft
generated:
  by: claude-code/claude-opus-5-5
  at: 2026-10-23T12:00:00+02:00
applies_to: colleague
---

# Summary
Short, practical, friendly Norwegian. He gets to the point in the first line, often replies with a single sentence and lets the signature block close the mail. The one long, structured format is the weekly report email to the whole team.
Based on 40 internal messages, 2025-10 to 2026-10. The source file had 55 usable messages. 15 of them went to external parties (manufacturers, suppliers, a consignment customer, an authority, a 3PL client) with a colleague on copy, so they are left out of this profile and are covered by those categories. 5 were forwards with no text of his own.

# Language
- Norwegian in 39 of 40 internal messages. English only to a colleague who doesn't speak Norwegian (1 message, opening "Hey,").
- He leaves English business and system terms in Norwegian sentences: "draft", "active", "stock / samples", "rejecte", "as is", "feedback", "pending".
- Production terms stay in English too: "styles" (not "stiler"), PPS, batch, bulk, SMS. A style already named is "denne" or "den", not "stilen" (Kriss, 2026-12-09).
- He uses everyday abbreviations: "evt", "mtp", "ifbm", "pga", "ca.".

# Formality and length
- Median about 23 words. 21 of 40 are under 25 words. One-liners are normal: "Fikser", "Tror dette er fikset nå", "Sendte til deg nå", "vedlagt", "Her er bestselgerlistene".
- No restating: once a point is clear, end the sentence there rather than adding a clause that repeats it (Kriss, 2026-12-09).
- He writes more only for:
  - the weekly report ("Kort oppsummert:", then `*` bullets with figures, then a short paragraph on what to watch);
  - process changes for the stores (bullets);
  - troubleshooting answers (bullets, one per issue).
  4 of 40 messages use bullets.
- Instructions are direct imperatives, often softened with "bare": "Bare gjør denne klar til henting …", "Bare bestill ny via … her", "Bare sjekk direkte med han på slikt fremover".
- Favours are asked as a past-conditional question: "kunne du sjekket det ved anledning", "Kunne du fulgt opp <Name> på dette".
- Questions are blunt: "Er dette …, eller bruker du noe på …?", "Usikker på hva de purrer på?"
- He reports done work in past tense, often without a subject: "Har opprettet mailen nå", "Har gitt tilgang til …", "Jeg har publisert vaktplanen for henne nå".
- He sends follow-ups as a separate short reply starting "PS." (3 times).
- Hard deadlines are rare. Timing is stated plainly: "i morgen", "fra og med neste uke".

# Greeting and sign-off
- **Closing rule (Kriss, 2026-10-23, see [general](/voice/general.md)):** "All the best," / "Vennlig hilsen," + "Kristoffer"; casual mail just "Kristoffer". The counts below describe his older mail, not what drafts should do.
- Greetings (40 internal):
  - no greeting: about 13 (quick replies)
  - "Hei,": 10
  - "Hei <first name>,": about 7 (the name is sometimes lowercase)
  - "Hei dere,": 4 (store teams, warehouse)
  - "Hei alle sammen,": 3 (weekly report and other group mails)
  - "Hei folkens,", "Hei!", "Hey,": 1 each
- Sign-off:
  - none, the message runs straight into the signature block: 25 of 40
  - "Kristoffer" alone on its own line: 15 of 40
  - Never "Best", "Hilsen" or "Mvh" to colleagues.
- Closing lines before the name: "Ha en god uke videre!" (weekly reports), "Ha en fin dag videre", "Si fra om hun trenger noe mer", "Si fra om dere mangler noe av …", "Om det er noen usikkerhet rundt …, gi beskjed!"

# Typical phrasing
- "Vedlagt rapporter for uken" / "Vedlagt er rapportene for uke <date>. Kort oppsummert:"
- "Her er …" (attachments)
- "Bare …" plus an imperative
- "Si fra om …" / "gi beskjed!"
- "Kobler inn <Name> her, som følger deg opp på …"
- "Pass på at …" / "Påse at alle i teamet deres er klar over denne endringen"
- "Minner om å …"
- "Tror dette er fikset nå" / "Fikser"
- "Verdt å følge med på." / "fint å se at …"
- "Ja det var helt riktig, supert"
- "Håper det går bra med deg." appears once, before asking a favour. It is not a standard opener.

# Never
- No "Best", "Vennlig hilsen" or "Mvh" in internal mail. "Vennlig hilsen," appears once in the file, to an external party.
- No "Dear", no "Hi", no emojis.
- ":)" appears once in 40 messages. Exclamation marks are rare and limited to "Hei!", "gi beskjed!" and the weekly-report closer.
- No long apologies or preamble. He doesn't open with small talk.

# Examples
Weekly report to the whole team, Norwegian (opening and close):
> Hei alle sammen,
>
> Vedlagt er rapportene for uke <date>. Kort oppsummert:
>
> * Omsetning konsern endte på ca. <amount>, litt over budsjett (<amount>). Mot fjoråret er den totale omsetningen opp <amount>.
>
> Ha en god uke videre!
>
> Kristoffer

Instruction to the warehouse team, Norwegian:
> Hei,
>
> Dere fikk nettopp inn en ordre til <Company>, som er en butikk-kunde. På <amount> <Style>.
>
> Sjekk at dere har de og at de er i god stand, uten alarm og prislapper. Så er det bare å sende som vanlig via <Company>.
>
> Kristoffer

Status after setting up access, Norwegian:
> Har opprettet mailen nå, <ref>. Hun skal ha fått mail til sin gmail med instruksjoner for å logge inn.
>
> Har gitt tilgang til budsjett og autosupplering. Si fra om hun trenger noe mer

Asking the team for input on a supplier claim, Norwegian:
> Hei folkens,
>
> Vi trenger få gitt en tilbakemelding på dette, så trenger litt feedback.
>
> De mener glidlåsene ikke er problem på <Style> og <Style>, er vi enig i dette?
>
> De foreslår <amount> rabatt på <Style>. Hvordan tror vi denne selger som den er? Skal vi rejecte hele, prøve å få den fikset, be om betydelig rabatt for å beholde as is?

Quick one-line reply, Norwegian:
> Er de draft i <Company>? Stock syncer ikke før de er active

Draft vs sent, status reply to a designer, Norwegian (Kriss edited the assistant's draft, 2026-12-09, thread 1a25b34cd46b2320). He cut the clause that repeated the point ("…, og ingenting er levert ennå"), wrote "Denne" instead of "Stilen", and kept the English trade term ("styles" for "stiler"):
> Asta Japan Black Dusk er FW26, ikke SS27. Den står på MO-0013 med 130 stk
>
> Denne gikk gjennom tre runder PPS før den ble godkjent for produksjon 19.10. […]
>
> Lisama har tidligere levert styles veldig sent når de ikke har fått en offisiell kansellering, så vi regner med at den fortsatt er på vei.

