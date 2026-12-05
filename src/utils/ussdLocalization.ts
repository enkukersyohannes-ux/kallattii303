import type {LanguageCode} from '../i18n/types';

export interface UssdScreenCopy {
  mainMenu: string;
  savingsMenu: string;
  savingsTip: string;
  savingsBalanceResult: (memberId: string, balance: number, goalText: string) => string;
  enterMemberIdPrompt: string;
  memberNotFound: string;
  unlockRequired: string;
  loanMenu: string;
  loanStatusResult: (lines: string[]) => string;
  noLoansYet: string;
  loanEnterAmount: string;
  loanInvalidAmount: string;
  loanChooseMonths: string;
  loanEstimateResult: (
    amount: number,
    months: number,
    fee: number,
    monthly: number,
    total: number
  ) => string;
  emergencyNumbers: string;
  callbackMenu: string;
  callbackSaved: (reqId: string, topicLabel: string) => string;
  callbackTopics: {
    savings: string;
    loan: string;
    urgent: string;
  };
  invalidChoice: string;
  goodbye: string;
  serviceUnavailable: string;
  loanLine: (id: string, status: string, amount: number, remaining: number) => string;
  goalSummary: (title: string, target: number) => string;
  noGoalSet: string;
}

export function calculateUssdLoanTerms(amountEtb: number, termMonths: number) {
  const annualRatePct = 12;
  const serviceFeeEtb = Math.round(amountEtb * 0.02);
  const interestEtb = Math.round(amountEtb * (annualRatePct / 100) * (termMonths / 12));
  const totalRepaymentEtb = amountEtb + interestEtb + serviceFeeEtb;
  const monthlyInstallmentEtb = Math.ceil(totalRepaymentEtb / termMonths);
  return {
    annualRatePct,
    serviceFeeEtb,
    interestEtb,
    totalRepaymentEtb,
    monthlyInstallmentEtb,
  };
}

const COPY: Record<LanguageCode, UssdScreenCopy> = {
  en: {
    mainMenu: [
      'Enat Bank USSD (*845#)',
      '1. My Savings & Goal',
      '2. Loan Info & Calculator',
      '3. Emergency Help Numbers',
      '4. Request Call Me Back',
      '0. Exit',
    ].join('\n'),
    savingsMenu: [
      'Enat Bank Savings',
      '1. Check Balance & Goal',
      '2. Simple Savings Tip',
      '0. Exit',
    ].join('\n'),
    savingsTip:
      'Saving even 50 or 100 ETB each week builds your safety fund. Dial *845# anytime to check your Enat Bank balance.',
    savingsBalanceResult: (memberId, balance, goalText) =>
      `Enat Bank (${memberId})\nSavings: ${balance.toLocaleString()} ETB\n${goalText}`,
    enterMemberIdPrompt: 'Enter your Member ID (example: ENAT-1001):',
    memberNotFound:
      'We could not match that Member ID or phone yet. Open Enat Bank in the app to save your ID check first.',
    unlockRequired:
      'Please enter your secret code in Safe Place first to check your Enat Bank account or request a callback.',
    loanMenu: [
      'Enat Bank Loans',
      '1. Check My Loan Status',
      '2. Loan Calculator',
      '0. Exit',
    ].join('\n'),
    loanStatusResult: (lines) => `My Enat Bank Loans:\n${lines.join('\n')}`,
    noLoansYet: 'You have no loan applications yet. Choose 2 to estimate a loan.',
    loanEnterAmount: 'Enter loan amount in ETB (between 500 and 100000):',
    loanInvalidAmount: 'Please enter a valid ETB amount between 500 and 100000.',
    loanChooseMonths: 'Choose repayment months:\n1. 3 months\n2. 6 months\n3. 12 months',
    loanEstimateResult: (amount, months, fee, monthly, total) =>
      [
        `Loan Estimate: ${amount.toLocaleString()} ETB (${months} mo)`,
        `Annual rate: 12% | Fee (2%): ${fee.toLocaleString()} ETB`,
        `Monthly pay: ${monthly.toLocaleString()} ETB`,
        `Total repay: ${total.toLocaleString()} ETB`,
      ].join('\n'),
    emergencyNumbers: [
      'Ethiopia Emergency Numbers:',
      '911 - Emergency Police',
      '991 - Addis Police',
      '907 - Ambulance',
      '939 - Fire & Rescue',
      '7711 - Women & Child Desk',
    ].join('\n'),
    callbackMenu: [
      'Request Human Helper Call',
      '1. Help with Savings',
      '2. Help with Loan',
      '3. Urgent Help Callback',
      '0. Exit',
    ].join('\n'),
    callbackSaved: (reqId, topicLabel) =>
      `Request saved (${reqId}). Topic: ${topicLabel}. A trained Enat Bank helper will contact you soon.`,
    callbackTopics: {
      savings: 'Savings Support',
      loan: 'Loan Guidance',
      urgent: 'Urgent Callback',
    },
    invalidChoice: 'Unknown choice. Please restart and pick a listed number.',
    goodbye: 'Thank you for using Enat Bank USSD (*845#). Stay safe.',
    serviceUnavailable: 'Service busy right now. Please try again soon.',
    loanLine: (id, status, amount, remaining) =>
      `${id}: ${status.toUpperCase()} (${amount.toLocaleString()} ETB, left ${remaining.toLocaleString()} ETB)`,
    goalSummary: (title, target) => `Goal: ${title} (${target.toLocaleString()} ETB)`,
    noGoalSet: 'No savings goal set yet.',
  },
  am: {
    mainMenu: [
      'እናት ባንክ USSD (*845#)',
      '1. የእኔ ቁጠባና ግብ',
      '2. የብድር መረጃና ማስያ',
      '3. የአስቸኳይ እርዳታ ቁጥሮች',
      '4. ደውሉልኝ መጠየቂያ',
      '0. ውጪ',
    ].join('\n'),
    savingsMenu: [
      'የእናት ባንክ ቁጠባ',
      '1. ቀሪ ሂሳብና ግብ እዪ',
      '2. ቀላል የቁጠባ ምክር',
      '0. ውጪ',
    ].join('\n'),
    savingsTip:
      'በሳምንት 50 ወይም 100 ብር እንኳን መቆጠብ ለአስቸኳይ ጊዜ ዋስትና ይገነባል። ሂሳብሽን ለማየት *845# ደውዪ።',
    savingsBalanceResult: (memberId, balance, goalText) =>
      `እናት ባንክ (${memberId})\nቁጠባ፡ ${balance.toLocaleString()} ብር\n${goalText}`,
    enterMemberIdPrompt: 'የአባልነት መለያ ቁጥርሽን አስገቢ (ምሳሌ፡ ENAT-1001)፦',
    memberNotFound:
      'ይህን መለያ ወይም ስልክ ማግኘት አልተቻለም። መጀመሪያ በእናት ባንክ ክፍል መታወቂያሽን አስቀምጪ።',
    unlockRequired:
      'የግል የእናት ባንክ ሂሳብሽን ለማየት ወይም የስልክ ጥሪ ለመጠየቅ እባክሽ መጀመሪያ የምስጢር ኮድሽን አስገቢ።',
    loanMenu: [
      'የእናት ባንክ ብድር',
      '1. የብድሬን ሁኔታ እዪ',
      '2. የብድር ማስያ',
      '0. ውጪ',
    ].join('\n'),
    loanStatusResult: (lines) => `የእኔ የእናት ባንክ ብድሮች፡\n${lines.join('\n')}`,
    noLoansYet: 'ገና የብድር ማመልከቻ የለሽም። ክፍያ ለማስላት 2ን ምረጪ።',
    loanEnterAmount: 'የብድር መጠን በብር ጻፊ (ከ500 እስከ 100000)፦',
    loanInvalidAmount: 'እባክሽ ከ500 እስከ 100000 ያለ ትክክለኛ ብር ጻፊ።',
    loanChooseMonths: 'የመክፈያ ወራት ምረጪ፡\n1. 3 ወራት\n2. 6 ወራት\n3. 12 ወራት',
    loanEstimateResult: (amount, months, fee, monthly, total) =>
      [
        `የብድር ግምት፡ ${amount.toLocaleString()} ብር (${months} ወራት)`,
        `ዓመታዊ ወለድ፡ 12% | የአገልግሎት ክፍያ (2%)፡ ${fee.toLocaleString()} ብር`,
        `ወርሃዊ ክፍያ፡ ${monthly.toLocaleString()} ብር`,
        `ጠቅላላ ተመላሽ፡ ${total.toLocaleString()} ብር`,
      ].join('\n'),
    emergencyNumbers: [
      'የኢትዮጵያ የአስቸኳይ ቁጥሮች፡',
      '911 - አስቸኳይ ፖሊስ',
      '991 - አዲስ አበባ ፖሊስ',
      '907 - አምቡላንስ',
      '939 - እሳት አደጋ',
      '7711 - የሴቶችና ህጻናት ቢሮ',
    ].join('\n'),
    callbackMenu: [
      'የሰው ረዳት እንዲደውል ጠይቂ',
      '1. የቁጠባ እርዳታ',
      '2. የብድር መረጃ እርዳታ',
      '3. አስቸኳይ የስልክ ጥሪ',
      '0. ውጪ',
    ].join('\n'),
    callbackSaved: (reqId, topicLabel) =>
      `ጥያቄሽ ተመዝግቧል (${reqId})። ርዕስ፡ ${topicLabel}። የሰለጠነ ረዳት በቅርቡ ይደውልልሻል።`,
    callbackTopics: {
      savings: 'የቁጠባ እርዳታ',
      loan: 'የብድር መመሪያ',
      urgent: 'አስቸኳይ ጥሪ',
    },
    invalidChoice: 'ትክክለኛ ምርጫ አይደለም። እንደገና ጀምረሽ ከዝርዝሩ ምረጪ።',
    goodbye: 'የእናት ባንክ USSD (*845#) ስለተጠቀምሽ እናመሰግናለን። ደህና ሁኚ።',
    serviceUnavailable: 'አገልግሎቱ ለጊዜው ተጨናንቋል። እባክሽ ትንሽ ቆይተሽ ሞክሪ።',
    loanLine: (id, status, amount, remaining) =>
      `${id}፡ ${status.toUpperCase()} (${amount.toLocaleString()} ብር፣ ቀሪ ${remaining.toLocaleString()} ብር)`,
    goalSummary: (title, target) => `ግብ፡ ${title} (${target.toLocaleString()} ብር)`,
    noGoalSet: 'ገና የቁጠባ ግብ አልተቀመጠም።',
  },
  om: {
    mainMenu: [
      'Enat Bank USSD (*845#)',
      '1. Qusannaa fi Kaayyoo Koo',
      '2. Odeeffannoo fi Shallaggii Liqii',
      '3. Lakkoofsota Hatattamaa',
      '4. Naaf Bilbilaa Gaafadhu',
      '0. Baʼi',
    ].join('\n'),
    savingsMenu: [
      'Qusannaa Enat Bank',
      '1. Haftee fi Kaayyoo Ilaali',
      '2. Gorsa Qusannaa Salphaa',
      '0. Baʼi',
    ].join('\n'),
    savingsTip:
      'Torbanitti Birrii 50 ykn 100 illee qusachuun wabii yeroo rakkinaa siif ijaara. Herrega kee ilaaluuf *845# bilbili.',
    savingsBalanceResult: (memberId, balance, goalText) =>
      `Enat Bank (${memberId})\nQusannaa: ${balance.toLocaleString()} ETB\n${goalText}`,
    enterMemberIdPrompt: 'Lakkoofsa Eenyummaa Miseensaa galchi (fakkeenyaaf: ENAT-1001):',
    memberNotFound:
      'Lakkoofsi miseensaa ykn bilbilli sun hin argamne. Dursa appii keessatti KYC Enat Bank olkaaʼi.',
    unlockRequired:
      'Herrega Enat Bank kee ilaaluuf ykn deebii bilbilaa gaafachuuf maaloo dursa koodii iccitii keetiin bani.',
    loanMenu: [
      'Liqii Enat Bank',
      '1. Haala Liqii Koo Ilaali',
      '2. Shallaggii Liqii',
      '0. Baʼi',
    ].join('\n'),
    loanStatusResult: (lines) => `Liqiiwwan Enat Bank Koo:\n${lines.join('\n')}`,
    noLoansYet: 'Iyyannoo liqii amma hin qabdu. Shallaguuf 2 filadhu.',
    loanEnterAmount: 'Hanga liqii Birriidhaan galchi (500 hanga 100000):',
    loanInvalidAmount: 'Maaloo hanga Birrii sirrii 500 hanga 100000 gidduu galchi.',
    loanChooseMonths: 'Jiʼoota kaffaltii filadhu:\n1. Jiʼa 3\n2. Jiʼa 6\n3. Jiʼa 12',
    loanEstimateResult: (amount, months, fee, monthly, total) =>
      [
        `Tilmaama Liqii: ${amount.toLocaleString()} ETB (jiʼa ${months})`,
        `Dhala waggaa: 12% | Tajaajila (2%): ${fee.toLocaleString()} ETB`,
        `Kaffaltii jiʼaa: ${monthly.toLocaleString()} ETB`,
        `Walitti deebii: ${total.toLocaleString()} ETB`,
      ].join('\n'),
    emergencyNumbers: [
      'Lakkoofsota Hatattamaa Itoophiyaa:',
      '911 - Poolisii Hatattamaa',
      '991 - Poolisii Finfinnee',
      '907 - Ambulaansii',
      '939 - Balaa Ibiddaa',
      '7711 - Deeskii Dubartootaa fi Daaʼimmanii',
    ].join('\n'),
    callbackMenu: [
      'Gargaaraa Namaa Bilbila Gaafadhu',
      '1. Gargaarsa Qusannaa',
      '2. Gargaarsa Liqii',
      '3. Deebii Bilbilaa Hatattamaa',
      '0. Baʼi',
    ].join('\n'),
    callbackSaved: (reqId, topicLabel) =>
      `Gaaffiin olkaaʼameera (${reqId}). Mata-duree: ${topicLabel}. Gargaaraan Enat Bank dhiyootti siif bilbila.`,
    callbackTopics: {
      savings: 'Deeggarsa Qusannaa',
      loan: 'Qajeelfama Liqii',
      urgent: 'Bilbila Hatattamaa',
    },
    invalidChoice: 'Filannoon hin beekamu. Irra deebiʼiitii lakkoofsa tarree keessaa filadhu.',
    goodbye: 'USSD Enat Bank (*845#) fayyadamuu keetiif galatoomi. Nagaa taʼi.',
    serviceUnavailable: 'Tajaajilli amma muddameera. Maaloo yeroo biraa yaali.',
    loanLine: (id, status, amount, remaining) =>
      `${id}: ${status.toUpperCase()} (${amount.toLocaleString()} ETB, hafe ${remaining.toLocaleString()} ETB)`,
    goalSummary: (title, target) => `Kaayyoo: ${title} (${target.toLocaleString()} ETB)`,
    noGoalSet: 'Kaayyoon qusannaa amma hin kaaʼamne.',
  },
  ti: {
    mainMenu: [
      'እናት ባንክ USSD (*845#)',
      '1. ዕቋረይን ሸቶይን',
      '2. ሓበሬታን መሐሰብን ልቓሕ',
      '3. ህጹጽ ቁጽርታት ሓገዝ',
      '4. ደውሉለይ ሕቶ',
      '0. ውጽኢ',
    ].join('\n'),
    savingsMenu: [
      'ዕቋር እናት ባንክ',
      '1. ቀሪ ሒሳብን ሸቶን ርኣዪ',
      '2. ቀሊል ምኽሪ ዕቋር',
      '0. ውጽኢ',
    ].join('\n'),
    savingsTip:
      'ኣብ ሰሙን 50 ወይ 100 ብር እኳ ምዕቋር ንህጹጽ እዋን ውሕስነት ይሃንጽ። ሒሳብኪ ንምርኣይ *845# ደውሊ።',
    savingsBalanceResult: (memberId, balance, goalText) =>
      `እናት ባንክ (${memberId})\nዕቋር፡ ${balance.toLocaleString()} ብር\n${goalText}`,
    enterMemberIdPrompt: 'መለለዪ ቁጽሪ ኣባልነትኪ ኣእትዊ (ኣብነት፡ ENAT-1001)፦',
    memberNotFound:
      'እዚ መለለዪ ወይ ስልኪ ክንረኽቦ ኣይከኣልናን። መጀመርታ ኣብ ኣፕ እናት ባንክ KYC ዓቅቢ።',
    unlockRequired:
      'ውልቃዊ ሒሳብ እናት ባንክኺ ንምርኣይ ወይ ጻውዒት ንምሕታት በጃኺ መጀመርታ ብምስጢራዊ ኮድኪ ክፈቲ።',
    loanMenu: [
      'ልቓሕ እናት ባንክ',
      '1. ኩነታት ልቓሐይ ርኣዪ',
      '2. መሐሰቢ ልቓሕ',
      '0. ውጽኢ',
    ].join('\n'),
    loanStatusResult: (lines) => `ናተይ ልቓሕ እናት ባንክ፡\n${lines.join('\n')}`,
    noLoansYet: 'ክሳብ ሕጂ መመልከቲ ልቓሕ የብልክን። ንምግማት 2 ምረጺ።',
    loanEnterAmount: 'መጠን ልቓሕ ብብር ኣእትዊ (ካብ 500 ክሳብ 100000)፦',
    loanInvalidAmount: 'በጃኺ ካብ 500 ክሳብ 100000 ቅኑዕ መጠን ብር ኣእትዊ።',
    loanChooseMonths: 'ናይ ክፍሊት ኣዋርሕ ምረጺ፡\n1. 3 ኣዋርሕ\n2. 6 ኣዋርሕ\n3. 12 ኣዋርሕ',
    loanEstimateResult: (amount, months, fee, monthly, total) =>
      [
        `ግምት ልቓሕ፡ ${amount.toLocaleString()} ብር (${months} ኣዋርሕ)`,
        `ዓመታዊ ወለድ፡ 12% | ክፍሊት ኣገልግሎት (2%)፡ ${fee.toLocaleString()} ብር`,
        `ወርሓዊ ክፍሊት፡ ${monthly.toLocaleString()} ብር`,
        `ጠቕላላ ተመላሲ፡ ${total.toLocaleString()} ብር`,
      ].join('\n'),
    emergencyNumbers: [
      'ህጹጽ ቁጽርታት ኢትዮጵያ፡',
      '911 - ህጹጽ ፖሊስ',
      '991 - ፖሊስ ኣዲስ ኣበባ',
      '907 - ኣምቡላንስ',
      '939 - ሓደጋ ሓዊ',
      '7711 - ቢሮ ደቂ ኣንስትዮን ህጻናትን',
    ].join('\n'),
    callbackMenu: [
      'ሓገዝ ሰብ ክድውለልኪ ሕተቲ',
      '1. ሓገዝ ዕቋር',
      '2. ሓገዝ ልቓሕ',
      '3. ህጹጽ ጻውዒት',
      '0. ውጽኢ',
    ].join('\n'),
    callbackSaved: (reqId, topicLabel) =>
      `ሕቶኺ ተዓቂቡ ኣሎ (${reqId})። ርእሲ፡ ${topicLabel}። ሓጋዚ እናት ባንክ ቀልጢፉ ክድውለልኪ እዩ።`,
    callbackTopics: {
      savings: 'ሓገዝ ዕቋር',
      loan: 'መምርሒ ልቓሕ',
      urgent: 'ህጹጽ ጻውዒት',
    },
    invalidChoice: 'ዘይተፈልጠ ምርጫ። ዳግም ጀሚርኪ ካብ ዝርዝር ምረጺ።',
    goodbye: 'ናይ እናት ባንክ USSD (*845#) ስለ ዝተጠቐምኪ የቐንየልና። ደሓን ኩኒ።',
    serviceUnavailable: 'ኣገልግሎት ሕጂ ተጸቒጡ ኣሎ። በጃኺ ድሕሪ ቁሩብ ፈትኒ።',
    loanLine: (id, status, amount, remaining) =>
      `${id}፡ ${status.toUpperCase()} (${amount.toLocaleString()} ብር፣ ዝተረፈ ${remaining.toLocaleString()} ብር)`,
    goalSummary: (title, target) => `ሸቶ፡ ${title} (${target.toLocaleString()} ብር)`,
    noGoalSet: 'ክሳብ ሕጂ ናይ ዕቋር ሸቶ ኣይተቐመጠን።',
  },
  so: {
    mainMenu: [
      'Enat Bank USSD (*845#)',
      '1. Kaydkayga & Yoolka',
      '2. Xogta & Xisaabiyaha Amaahda',
      '3. Lambarada Gurmadka Degdegga ah',
      '4. Codso Dib ii Soo Wac',
      '0. Ka Bax',
    ].join('\n'),
    savingsMenu: [
      'Kaydka Enat Bank',
      '1. Eeg Haraaga & Yoolka',
      '2. Talo Kayd Fudud',
      '0. Ka Bax',
    ].join('\n'),
    savingsTip:
      'Kaydinta xitaa 50 ama 100 ETB toddobaad kasta waxay kuu dhisaysaa badbaado. Garaac *845# si aad u eegto haraagaaga Enat Bank.',
    savingsBalanceResult: (memberId, balance, goalText) =>
      `Enat Bank (${memberId})\nKaydka: ${balance.toLocaleString()} ETB\n${goalText}`,
    enterMemberIdPrompt: 'Geli Lambarka Xubintaada (tusaale: ENAT-1001):',
    memberNotFound:
      'Ma helin Lambarka Xubinta ama taleefankaas. Marka hore ka kaydi hubinta KYC gudaha app-ka Enat Bank.',
    unlockRequired:
      'Fadlan marka hore ku fur koodhkaaga sirta ah si aad u eegto xisaabtaada Enat Bank ama u codsato wicitaan.',
    loanMenu: [
      'Amaahda Enat Bank',
      '1. Eeg Xaaladda Amaahdayda',
      '2. Xisaabiyaha Amaahda',
      '0. Ka Bax',
    ].join('\n'),
    loanStatusResult: (lines) => `Amaahdahayga Enat Bank:\n${lines.join('\n')}`,
    noLoansYet: 'Weli ma lihid codsi amaah ah. Dooro 2 si aad u xisaabiso amaah.',
    loanEnterAmount: 'Geli lacagta amaahda ee ETB (500 ilaa 100000):',
    loanInvalidAmount: 'Fadlan geli qaddar ETB ah oo u dhexeeya 500 iyo 100000.',
    loanChooseMonths: 'Dooro bilaha bixinta:\n1. 3 bilood\n2. 6 bilood\n3. 12 bilood',
    loanEstimateResult: (amount, months, fee, monthly, total) =>
      [
        `Qiyaasta Amaahda: ${amount.toLocaleString()} ETB (${months} bilood)`,
        `Dulsaarka sanadka: 12% | Khidmad (2%): ${fee.toLocaleString()} ETB`,
        `Bixinta bisha: ${monthly.toLocaleString()} ETB`,
        `Wadarta bixinta: ${total.toLocaleString()} ETB`,
      ].join('\n'),
    emergencyNumbers: [
      'Lambarada Degdegga ah ee Itoobiya:',
      '911 - Booliska Degdegga ah',
      '991 - Booliska Addis Ababa',
      '907 - Ambalaasta',
      '939 - Dab-damiska',
      '7711 - Xafiiska Haweenka & Carruurta',
    ].join('\n'),
    callbackMenu: [
      'Codso Wicitaanka Caawiye Baniʼaadam',
      '1. Caawimaadda Kaydka',
      '2. Caawimaadda Amaahda',
      '3. Wicitaan Degdeg ah',
      '0. Ka Bax',
    ].join('\n'),
    callbackSaved: (reqId, topicLabel) =>
      `Codsiga waa la kaydiyay (${reqId}). Mawduuca: ${topicLabel}. Caawiye tababaran oo Enat Bank ah ayaa dhakhso ku soo wici doona.`,
    callbackTopics: {
      savings: 'Taageerada Kaydka',
      loan: 'Hagidda Amaahda',
      urgent: 'Wicitaan Degdeg ah',
    },
    invalidChoice: 'Doorasho aan la aqoon. Fadlan dib u bilow oo dooro lambar liiska ku jira.',
    goodbye: 'Waad ku mahadsan tahay isticmaalka Enat Bank USSD (*845#). Nabadgelyo.',
    serviceUnavailable: 'Adeeggu hadda wuu mashquulsan yahay. Fadlan mar dambe isku day.',
    loanLine: (id, status, amount, remaining) =>
      `${id}: ${status.toUpperCase()} (${amount.toLocaleString()} ETB, hartay ${remaining.toLocaleString()} ETB)`,
    goalSummary: (title, target) => `Yoolka: ${title} (${target.toLocaleString()} ETB)`,
    noGoalSet: 'Weli yool kayd ah lama dejin.',
  },
};

export function getUssdCopy(lang: string | undefined): UssdScreenCopy {
  if (lang === 'am' || lang === 'om' || lang === 'ti' || lang === 'so' || lang === 'en') {
    return COPY[lang];
  }
  return COPY.en;
}
