# German Language Learning - Anki Card Generator

A TypeScript project that generates Anki flashcards for German language learning, focusing on the most frequently used German verbs and nouns.

## 📚 Overview

This project contains two main scripts that generate Anki-compatible CSV files:

1. **German Verbs** - 500 most common German verbs with conjugations
2. **German Nouns** - 2000 most frequent German nouns with articles and plurals

## 🚀 Features

### German Verbs (`commonVerbsScript.ts`)

- Scrapes the top 500 German verbs from [verben.org](https://verben.org/en/top-500-german-verbs/)
- Includes conjugations (Präteritum, Partizip II)
- Identifies auxiliary verbs (haben/sein)
- Handles irregular verbs with manual overrides
- Marks reflexive verbs
- Provides English translations

### German Nouns (`commonNounsScript.ts`)

- Processes 2000 most frequent German nouns from [frequency lists](https://frequencylists.blogspot.com/2015/12/the-2000-most-frequent-german-nouns.html)
- Includes articles (der/die/das)
- Shows plural forms
- Handles uncountable nouns
- Provides English translations

## 📦 Installation

1. Clone the repository:

```bash
git clone <repository-url>
cd german
```

2. Install dependencies:

```bash
yarn install
# or
npm install
```

## 🛠️ Usage

### Generate German Verbs

```bash
yarn start
# or
npx tsx commonVerbsScript.ts
```

### Generate German Nouns

```bash
npx tsx commonNounsScript.ts
```

### Development Mode

```bash
yarn dev
# or
npx tsx watch commonVerbsScript.ts
```

## 📄 Output Files

### `german-500-verbs-anki.csv`

- **Front**: German infinitive verb
- **Back**: English translation + conjugations + auxiliary verb
- **Tags**: verb type (weak/irregular/scraped), rank

Example:

```
Front: gehen
Back: to go, walk

Präteritum: ging
Partizip II: gegangen
Auxiliary: ist
Tags: irregular,rank-6
```

### `german-2000-nouns-anki.csv`

- **Front**: English translation
- **Back**: German article + noun + plural
- **Tags**: noun, rank, article type

Example:

```
Front: Time
Back: Die Zeit

Plural: Die Zeiten
Tags: noun,rank-1,die
```

## 🏗️ Project Structure

```
german/
├── commonVerbsScript.ts      # Verb scraping and generation
├── commonNounsScript.ts      # Noun processing and generation
├── german-500-verbs-anki.csv # Generated verb cards
├── german-2000-nouns-anki.csv # Generated noun cards
├── package.json              # Dependencies and scripts
└── README.md                 # This file
```

## 🔧 Technical Details

### Dependencies

- **jsdom**: HTML parsing for web scraping
- **p-limit**: Rate limiting for web requests
- **tsx**: TypeScript execution
- **typescript**: Type checking

### Verb Processing

- Web scraping with rate limiting (8 concurrent requests)
- Manual overrides for irregular verbs
- Automatic weak verb conjugation rules
- Motion verb detection for auxiliary verb selection

### Noun Processing

- Tab-separated data parsing
- Article extraction (der/die/das)
- Plural form handling
- Uncountable noun detection

## 📊 Data Sources

- **Verbs**: [verben.org - Top 500 German Verbs](https://verben.org/en/top-500-german-verbs/)
- **Nouns**: [Frequency Lists - 2000 Most Frequent German Nouns](https://frequencylists.blogspot.com/2015/12/the-2000-most-frequent-german-nouns.html)

## 🎯 Importing to Anki

1. Open Anki
2. Go to File → Import
3. Select the generated CSV file
4. Choose your deck
5. Select "Comma-separated values"
6. Map fields: Front → Front, Back → Back, Tags → Tags
7. Import the cards

## 🚨 Important Notes

- The verb script makes web requests to verben.org - be respectful of their servers
- Some verbs may have multiple meanings - the script includes the most common translation
- Uncountable nouns are marked as "uncountable" in the plural field
- The noun list includes some duplicates that are automatically removed

## 🤝 Contributing

Feel free to submit issues or pull requests to improve the scripts or add more language learning resources.

## 📝 License

MIT License - see package.json for details.

## 👨‍💻 Author

Created by dan for German language learning.

---

**Happy Learning! 🇩🇪📚**
