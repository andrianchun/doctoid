export type FornasStatus = 'ya' | 'restriksi' | 'non'

export interface StandardDrug {
  name: string
  category: 'Farmakologi' | 'Non-Farmakologi'
  commonDosages: string[]
  aliases?: string[]
  route?: 'oral' | 'iv' | 'sc' | 'topical' | 'inhalasi'
  fornas?: FornasStatus
  fornasNote?: string
}

export interface StandardProcedure {
  name: string
  icd9: string
  category: 'Laboratorium' | 'Radiologi' | 'Lainnya' | 'Diagnostik' | 'Non-Farmakologi'
  aliases?: string[]
}

export interface StandardDiagnosis {
  name: string
  icd10: string
  category: 'Neurologi' | 'IPD' | 'Kardiologi' | 'Lainnya'
  aliases?: string[]
}

export const STANDARD_DRUGS: StandardDrug[] = [
  // Antihipertensi & Kardiovaskular
  {
    name: 'Amlodipine',
    category: 'Farmakologi',
    commonDosages: ['5 mg (1-0-0)', '10 mg (1-0-0)', '5 mg (0-0-1)', '10 mg (0-0-1)'],
    aliases: ['amlo', 'amlodipin', 'norvask'],
    route: 'oral',
  },
  {
    name: 'Candesartan',
    category: 'Farmakologi',
    commonDosages: ['8 mg (0-0-1)', '16 mg (0-0-1)', '8 mg (1-0-0)', '16 mg (1-0-0)'],
    aliases: ['cande', 'blopress'],
    route: 'oral',
  },
  {
    name: 'Valsartan',
    category: 'Farmakologi',
    commonDosages: ['80 mg (0-0-1)', '160 mg (0-0-1)', '80 mg (1-0-0)'],
    aliases: ['diovan'],
    route: 'oral',
  },
  {
    name: 'Bisoprolol',
    category: 'Farmakologi',
    commonDosages: ['2.5 mg (1-0-0)', '5 mg (1-0-0)', '1.25 mg (1-0-0)'],
    aliases: ['biso', 'concor'],
    route: 'oral',
  },
  {
    name: 'Ramipril',
    category: 'Farmakologi',
    commonDosages: ['5 mg (0-0-1)', '10 mg (0-0-1)', '2.5 mg (0-0-1)'],
    aliases: ['triatec'],
    route: 'oral',
  },
  {
    name: 'Captopril',
    category: 'Farmakologi',
    commonDosages: ['3 x 12.5 mg po', '3 x 25 mg po', '2 x 25 mg po'],
    aliases: ['capto'],
    route: 'oral',
  },
  {
    name: 'Nicardipine',
    category: 'Farmakologi',
    commonDosages: ['Titrasi 0.5 - 5 mcg/kgBB/menit iv pump', 'Titrasi mulai 5 mg/jam iv syringe pump'],
    aliases: ['perdipine', 'nicar'],
    route: 'iv',
  },
  {
    name: 'Diltiazem',
    category: 'Farmakologi',
    commonDosages: ['3 x 30 mg po', 'titrasi 5-15 mg/jam iv pump', '1 x 100 mg po (SR)'],
    aliases: ['herbesser'],
    route: 'oral',
  },
  {
    name: 'Furosemide',
    category: 'Farmakologi',
    commonDosages: ['1 x 20 mg iv', '2 x 20 mg iv', '1 x 40 mg po pagi', 'titrasi 5-10 mg/jam iv'],
    aliases: ['lasix', 'furo'],
    route: 'iv',
  },
  {
    name: 'Spironolactone',
    category: 'Farmakologi',
    commonDosages: ['1 x 25 mg po pagi', '1 x 50 mg po pagi'],
    aliases: ['spiro', 'aldactone'],
    route: 'oral',
  },

  // Neuroprotektor & Sirkulasi Serebral
  {
    name: 'Citicoline',
    category: 'Farmakologi',
    commonDosages: ['2 x 500 mg iv', '2 x 250 mg iv', '2 x 500 mg po', '1 x 1000 mg iv drip'],
    aliases: ['citi', 'citikolin', 'brainact', 'nicholin'],
    route: 'iv',
    fornas: 'non',
    fornasNote: 'Non-Fornas BPJS (umumnya pasien Umum / persetujuan khusus)',
  },
  {
    name: 'Piracetam',
    category: 'Farmakologi',
    commonDosages: ['3 x 3 gr iv', '4 x 3 gr iv', '3 x 1200 mg po', '1 x 12 gr iv drip bolus'],
    aliases: ['pira', 'nootropil'],
    route: 'iv',
    fornas: 'restriksi',
    fornasNote: 'Fornas: restriksi CVA / cedera otak berat / pasca-trepanasi',
  },

  // Antiplatelet & Antikoagulan
  {
    name: 'Aspilet (Asam Asetilsalisilat)',
    category: 'Farmakologi',
    commonDosages: ['1 x 80 mg po pc', '1 x 160 mg po (loading)', '1 x 100 mg po pc'],
    aliases: ['aspi', 'aspirin', 'asetosal', 'thrombo aspilets'],
    route: 'oral',
  },
  {
    name: 'Clopidogrel',
    category: 'Farmakologi',
    commonDosages: ['1 x 75 mg po', '300 mg po (loading)', '75 mg (0-0-1)'],
    aliases: ['clopi', 'plavix'],
    route: 'oral',
    fornas: 'restriksi',
    fornasNote: 'Fornas: ACS/PCI, stroke iskemik intoleran aspirin (Sp.S/Sp.JP/Sp.PD)',
  },
  {
    name: 'Cilostazol',
    category: 'Farmakologi',
    commonDosages: ['2 x 100 mg po ac', '2 x 50 mg po ac'],
    aliases: ['pletaal', 'cilo'],
    route: 'oral',
    fornas: 'restriksi',
    fornasNote: 'Fornas: PAD / klaudikasio intermiten (Sp.JP/Sp.PD)',
  },
  {
    name: 'Warfarin',
    category: 'Farmakologi',
    commonDosages: ['1 x 2 mg po malam', '1 x 3 mg po malam', '1 x 5 mg po malam'],
    aliases: ['simarc'],
    route: 'oral',
  },

  // Hipolipidemik / Statin
  {
    name: 'Atorvastatin',
    category: 'Farmakologi',
    commonDosages: ['20 mg po (0-0-1)', '40 mg po (0-0-1)', '10 mg po (0-0-1)'],
    aliases: ['ator', 'lipitor', 'statin'],
    route: 'oral',
  },
  {
    name: 'Simvastatin',
    category: 'Farmakologi',
    commonDosages: ['20 mg po (0-0-1)', '10 mg po (0-0-1)', '40 mg po (0-0-1)'],
    aliases: ['simva'],
    route: 'oral',
  },
  {
    name: 'Fenofibrate',
    category: 'Farmakologi',
    commonDosages: ['1 x 100 mg po malam', '1 x 300 mg po malam', '1 x 145 mg po malam'],
    aliases: ['feno', 'tricor'],
    route: 'oral',
  },

  // Antiedema Serebral
  {
    name: 'Manitol 20%',
    category: 'Farmakologi',
    commonDosages: ['6 x 100 cc iv cepat (tiap 4 jam)', '4 x 125 cc iv cepat (tiap 6 jam)', '6 x 125 cc iv cepat', 'tapering off: 3 x 100 cc iv'],
    aliases: ['mannitol', 'osmo'],
    route: 'iv',
  },

  // Antiepilepsi & Antikonvulsan
  {
    name: 'Phenytoin',
    category: 'Farmakologi',
    commonDosages: ['3 x 100 mg iv bolus perlahan', '3 x 100 mg po', '100 mg - 0 - 200 mg po', 'Loading 15-20 mg/kgBB dlm NaCl'],
    aliases: ['dilantin', 'kutoin', 'fenitoin'],
    route: 'iv',
  },
  {
    name: 'Asam Valproat',
    category: 'Farmakologi',
    commonDosages: ['2 x 250 mg po', '2 x 500 mg po', 'syrup 3 x 250 mg', 'Depakote ER 1 x 500 mg po malam'],
    aliases: ['valproat', 'depakote', 'valproic'],
    route: 'oral',
  },
  {
    name: 'Levetiracetam',
    category: 'Farmakologi',
    commonDosages: ['2 x 500 mg iv', '2 x 500 mg po', '2 x 1000 mg po'],
    aliases: ['keppra', 'leveti'],
    route: 'iv',
    fornas: 'restriksi',
    fornasNote: 'Fornas: epilepsi tambahan/refrakter (resep Sp.S)',
  },
  {
    name: 'Diazepam',
    category: 'Farmakologi',
    commonDosages: ['1 x 5-10 mg iv perlahan (bila kejang)', '1 x 10 mg rectal supp (anak/dewasa bila kejang)'],
    aliases: ['valium', 'stesolid'],
    route: 'iv',
  },
  {
    name: 'Midazolam',
    category: 'Farmakologi',
    commonDosages: ['Titrasi 1-5 mg/jam iv pump', 'Bolus 2.5-5 mg iv bila kejang'],
    aliases: ['dormicum'],
    route: 'iv',
  },

  // Neuropatik & Analgetik
  {
    name: 'Gabapentin',
    category: 'Farmakologi',
    commonDosages: ['1 x 100 mg po malam', '1 x 300 mg po malam', '2 x 300 mg po', '3 x 300 mg po'],
    aliases: ['gaba', 'neurontin'],
    route: 'oral',
  },
  {
    name: 'Pregabalin',
    category: 'Farmakologi',
    commonDosages: ['1 x 75 mg po malam', '2 x 75 mg po', '2 x 150 mg po'],
    aliases: ['lyrica', 'prega'],
    route: 'oral',
    fornas: 'restriksi',
    fornasNote: 'Fornas: nyeri neuropatik berat / epilepsi fokal (Sp.S)',
  },
  {
    name: 'Mecobalamin',
    category: 'Farmakologi',
    commonDosages: ['3 x 500 mcg po', '1 x 500 mcg iv', '2 x 500 mcg po'],
    aliases: ['meco', 'methycobal', 'vitamin b12'],
    route: 'oral',
    fornas: 'restriksi',
    fornasNote: 'Fornas: neuropati perifer DM / gagal ginjal HD',
  },
  {
    name: 'Paracetamol',
    category: 'Farmakologi',
    commonDosages: ['3 x 1 gr iv drip (k/p)', '3 x 500 mg po', '3 x 650 mg po', '1 gr iv drip extra demam/nyeri'],
    aliases: ['pct', 'sanmol', 'pamol'],
    route: 'oral',
  },
  {
    name: 'Ketorolac',
    category: 'Farmakologi',
    commonDosages: ['3 x 30 mg iv (maks 3-5 hari)', '2 x 30 mg iv'],
    aliases: ['keto', 'toradol'],
    route: 'iv',
  },
  {
    name: 'Tramadol',
    category: 'Farmakologi',
    commonDosages: ['2 x 50 mg iv perlahan', '1 x 50 mg drip'],
    aliases: ['trama'],
    route: 'iv',
  },

  // Gastroprotektor & Antiemetik
  {
    name: 'Omeprazole',
    category: 'Farmakologi',
    commonDosages: ['2 x 40 mg iv', '1 x 40 mg iv', '1 x 20 mg po ac pagi', '2 x 20 mg po ac'],
    aliases: ['ome', 'ozid'],
    route: 'iv',
  },
  {
    name: 'Lansoprazole',
    category: 'Farmakologi',
    commonDosages: ['2 x 30 mg iv', '1 x 30 mg po ac pagi', '2 x 30 mg po ac'],
    aliases: ['lanso', 'inazol'],
    route: 'oral',
  },
  {
    name: 'Pantoprazole',
    category: 'Farmakologi',
    commonDosages: ['2 x 40 mg iv', '1 x 40 mg iv'],
    aliases: ['panto'],
    route: 'iv',
    fornas: 'restriksi',
    fornasNote: 'Fornas: perdarahan saluran cerna / rawat inap tidak bisa oral',
  },
  {
    name: 'Ranitidine',
    category: 'Farmakologi',
    commonDosages: ['2 x 50 mg iv', '2 x 150 mg po ac'],
    aliases: ['rani'],
    route: 'iv',
  },
  {
    name: 'Ondansetron',
    category: 'Farmakologi',
    commonDosages: ['3 x 4 mg iv', '3 x 8 mg iv', '2 x 4 mg iv (k/p mual)'],
    aliases: ['ondan', 'narfoz'],
    route: 'iv',
  },
  {
    name: 'Metoclopramide',
    category: 'Farmakologi',
    commonDosages: ['3 x 10 mg iv', '3 x 10 mg po ac'],
    aliases: ['meto', 'primperan'],
    route: 'iv',
  },
  {
    name: 'Sucralfate',
    category: 'Farmakologi',
    commonDosages: ['3 x 1 C po ac (sebelum makan)', '4 x 1 C po ac'],
    aliases: ['sucral', 'episan'],
    route: 'oral',
  },

  // Antidiabetes
  {
    name: 'Metformin',
    category: 'Farmakologi',
    commonDosages: ['3 x 500 mg po dc (saat makan)', '2 x 500 mg po dc', '1 x 500 mg po dc', '2 x 850 mg po dc'],
    aliases: ['metfor', 'glucophage'],
    route: 'oral',
  },
  {
    name: 'Glimepiride',
    category: 'Farmakologi',
    commonDosages: ['1 x 1 mg po pagi ac', '1 x 2 mg po pagi ac', '1 x 3 mg po pagi ac'],
    aliases: ['glime', 'amaryl'],
    route: 'oral',
  },
  {
    name: 'Insulin Rapid (Novorapid/Apidra)',
    category: 'Farmakologi',
    commonDosages: ['3 x 4 unit sc ac', '3 x 6 unit sc ac', '3 x 8 unit sc ac', 'Regulasi Sliding Scale per 6 jam sc'],
    aliases: ['novorapid', 'apidra', 'insulin pendek'],
    route: 'sc',
  },
  {
    name: 'Insulin Basal (Lantus/Levemir)',
    category: 'Farmakologi',
    commonDosages: ['1 x 10 unit sc malam (22.00)', '1 x 12 unit sc malam (22.00)', '1 x 14 unit sc malam'],
    aliases: ['lantus', 'levemir', 'insulin panjang'],
    route: 'sc',
  },

  // Antibiotik
  {
    name: 'Ceftriaxone',
    category: 'Farmakologi',
    commonDosages: ['2 x 1 gr iv (skin test)', '1 x 2 gr iv (skin test)'],
    aliases: ['ceftri', 'rocephin'],
    route: 'iv',
  },
  {
    name: 'Cefotaxime',
    category: 'Farmakologi',
    commonDosages: ['3 x 1 gr iv (skin test)', '2 x 1 gr iv (skin test)'],
    aliases: ['cefo'],
    route: 'iv',
  },
  {
    name: 'Meropenem',
    category: 'Farmakologi',
    commonDosages: ['3 x 1 gr iv drip 3 jam', '3 x 500 mg iv'],
    aliases: ['mero', 'meronem'],
    route: 'iv',
    fornas: 'restriksi',
    fornasNote: 'Fornas: sepsis / infeksi berat sesuai kultur & PPRA',
  },
  {
    name: 'Levofloxacin',
    category: 'Farmakologi',
    commonDosages: ['1 x 750 mg iv drip perlahan', '1 x 500 mg iv drip', '1 x 500 mg po'],
    aliases: ['levo', 'cravit'],
    route: 'iv',
  },

  // Cairan & Elektrolit
  {
    name: 'Infus NaCl 0.9%',
    category: 'Farmakologi',
    commonDosages: ['1500 cc / 24 jam (20 tpm makro)', '1000 cc / 24 jam (14 tpm makro)', '2000 cc / 24 jam (28 tpm makro)'],
    aliases: ['ns', 'normal saline', 'nacl'],
    route: 'iv',
  },
  {
    name: 'Infus Asering',
    category: 'Farmakologi',
    commonDosages: ['1500 cc / 24 jam (20 tpm)', '1000 cc / 24 jam (14 tpm)'],
    aliases: ['asering'],
    route: 'iv',
  },
  {
    name: 'Kalium L-aspartat / KSR',
    category: 'Farmakologi',
    commonDosages: ['3 x 1 tab po', '2 x 1 tab po', 'KCL 25 mEq dlm 500 cc NaCl 0.9% drip 8 jam'],
    aliases: ['ksr', 'kalium', 'kcl'],
    route: 'oral',
  },

  // Non-Farmakologi
  {
    name: 'Head Up 30 Derajat',
    category: 'Non-Farmakologi',
    commonDosages: ['Pertahankan posisi kepala 30° cegah TTIK'],
    aliases: ['head up', 'elevasi kepala'],
  },
  {
    name: 'Oksigen Nasal Kanul',
    category: 'Non-Farmakologi',
    commonDosages: ['3 lpm nasal kanul', '2-4 lpm nasal kanul target SpO2 >= 95%'],
    aliases: ['o2', 'oksigen', 'nasal kanul'],
  },
  {
    name: 'Fisioterapi Motorik & ROM Aktif/Pasif',
    category: 'Non-Farmakologi',
    commonDosages: ['Latihan mobilisasi bertahap & alih baring per 2 jam'],
    aliases: ['fisioterapi', 'rom', 'alih baring'],
  },
  {
    name: 'Nutrisi Sonde NGT',
    category: 'Non-Farmakologi',
    commonDosages: ['6 x 200 cc cair sonde bertahap (1500-1800 kkal)'],
    aliases: ['ngt', 'sonde', 'diet cair'],
  },
]

export const STANDARD_PROCEDURES: StandardProcedure[] = [
  // Radiologi
  {
    name: 'CT-Scan Kepala Non-Kontras',
    icd9: '87.03',
    category: 'Radiologi',
    aliases: ['ct', 'ct scan', 'ct kepala', 'msct', 'head ct', 'ct-scan'],
  },
  {
    name: 'CT-Scan Kepala dg Kontras',
    icd9: '87.04',
    category: 'Radiologi',
    aliases: ['ct kontras', 'ct scan kontras', 'head ct contrast'],
  },
  {
    name: 'CT Angiography (CTA) Kepala / Leher',
    icd9: '87.41',
    category: 'Radiologi',
    aliases: ['cta', 'ct angiografi', 'cta kepala', 'angiografi ct'],
  },
  {
    name: 'MRI Kepala & MRA',
    icd9: '88.91',
    category: 'Radiologi',
    aliases: ['mri', 'mri kepala', 'mra', 'brain mri', 'mri brain'],
  },
  {
    name: 'Foto Thorax AP/PA',
    icd9: '87.44',
    category: 'Radiologi',
    aliases: ['cxr', 'thorax', 'foto rontgen dada', 'rontgen thorax', 'ro thorax', 'foto thorax'],
  },
  {
    name: 'USG Doppler Carotis',
    icd9: '88.71',
    category: 'Radiologi',
    aliases: ['doppler', 'carotis', 'usg karotis'],
  },
  {
    name: 'USG Abdomen',
    icd9: '88.76',
    category: 'Radiologi',
    aliases: ['usg', 'usg abd'],
  },

  // Laboratorium
  {
    name: 'Darah Lengkap (DL)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['dl', 'darah rutin', 'cbc', 'hemoglobin leukosit', 'leukosit'],
  },
  {
    name: 'GDA / GDS Rutin',
    icd9: '90.53',
    category: 'Laboratorium',
    aliases: ['gda', 'gds', 'gula darah', 'glukosa acak', 'gula'],
  },
  {
    name: 'Gula Darah Puasa (GDP)',
    icd9: '90.53',
    category: 'Laboratorium',
    aliases: ['gdp', 'gula darah puasa', 'fbs'],
  },
  {
    name: 'Gula Darah 2 Jam PP (GD2PP)',
    icd9: '90.53',
    category: 'Laboratorium',
    aliases: ['gd2pp', 'gula darah 2 jam pp', '2 jam pp'],
  },
  {
    name: 'Elektrolit Darah (SE Darah - Na/K/Cl)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['se', 'se darah', 'elektrolit', 'elektrolit darah', 'natrium kalium klorida', 'kalium', 'natrium'],
  },
  {
    name: 'Elektrolit Urine (SE Urine - Na/K/Cl)',
    icd9: '91.39',
    category: 'Laboratorium',
    aliases: ['se urine', 'se urin', 'elektrolit urine', 'elektrolit urin', 'natrium urine'],
  },
  {
    name: 'Faal Ginjal (Ureum / Kreatinin)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['ur cr', 'ureum', 'kreatinin', 'rft', 'bun cr', 'fungsi ginjal'],
  },
  {
    name: 'Faal Hati (SGOT / SGPT)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['lft', 'sgot', 'sgpt', 'ast alt', 'fungsi hati'],
  },
  {
    name: 'Profil Lipid (Kol/TG/HDL/LDL)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['profil lipid', 'lipid', 'kolesterol', 'trigliserida', 'ldl', 'hdl', 'kol'],
  },
  {
    name: 'Asam Urat (AU)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['au', 'asam urat', 'uric acid'],
  },
  {
    name: 'Albumin Serum',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['albumin', 'alb'],
  },
  {
    name: 'D-Dimer',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['d-dimer', 'd dimer', 'ddimer'],
  },
  {
    name: 'LED / CRP',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['led', 'crp'],
  },
  {
    name: 'Koagulasi (PT / APTT / INR)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['fh', 'fh inr', 'pt', 'aptt', 'pt aptt', 'inr', 'faal hemostasis', 'hemostasis'],
  },
  {
    name: 'HbA1c',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['hba1c', 'a1c'],
  },
  {
    name: 'Analisa Gas Darah (AGD)',
    icd9: '89.65',
    category: 'Laboratorium',
    aliases: ['agd', 'bga', 'astrup'],
  },
  {
    name: 'Troponin I / T Kuantitatif',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['trop', 'troponin'],
  },
  {
    name: 'Urinalisis Lengkap',
    icd9: '91.39',
    category: 'Laboratorium',
    aliases: ['ul', 'urine lengkap', 'urinalisis'],
  },
  {
    name: 'Kultur Darah & Uji Sensitivitas',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['kultur darah', 'kultur'],
  },
  {
    name: 'Kultur Sputum & BTA',
    icd9: '90.49',
    category: 'Laboratorium',
    aliases: ['sputum', 'bta', 'kultur dahak'],
  },
  {
    name: 'TCM / GeneXpert MTB',
    icd9: '90.49',
    category: 'Laboratorium',
    aliases: ['tcm', 'genexpert', 'xpert', 'tb'],
  },
  {
    name: 'Kultur Urin & Uji Sensitivitas',
    icd9: '91.39',
    category: 'Laboratorium',
    aliases: ['kultur urin', 'kultur urine'],
  },
  {
    name: 'Kalsium & Magnesium Serum (Ca/Mg)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['ca', 'mg', 'kalsium', 'magnesium', 'ca ion'],
  },
  {
    name: 'Bilirubin Total / Direk / Indirek',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['bilirubin', 'bil tot'],
  },
  {
    name: 'Procalcitonin (PCT)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['procalcitonin', 'pct'],
  },
  {
    name: 'Laktat Serum',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['laktat', 'lactate'],
  },
  {
    name: 'Fungsi Tiroid (TSH / FT4)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['tsh', 'ft4', 'tiroid', 't3 t4'],
  },
  {
    name: 'Panel Hepatitis (HBsAg / Anti-HCV)',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['hbsag', 'anti hcv', 'hepatitis'],
  },
  {
    name: 'Screening HIV',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['hiv', 'pitc', 'vct'],
  },
  {
    name: 'Widal / Tubex / NS1 / IgM Dengue',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['widal', 'tubex', 'ns1', 'dengue'],
  },
  {
    name: 'Ferritin / SI / TIBC',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['ferritin', 'si tibc', 'profil besi'],
  },
  {
    name: 'Feses Lengkap & Darah Samar',
    icd9: '90.99',
    category: 'Laboratorium',
    aliases: ['fl', 'feses lengkap', 'benzidine'],
  },
  {
    name: 'Osmolaritas Darah / Urine',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['osmolaritas', 'osmolalitas'],
  },
  {
    name: 'Keton Darah / Urine',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['keton', 'keton darah', 'keton urine'],
  },
  {
    name: 'CK-MB / CK Total',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['ckmb', 'ck-mb', 'ck'],
  },
  {
    name: 'NT-proBNP / BNP',
    icd9: '90.59',
    category: 'Laboratorium',
    aliases: ['bnp', 'nt-probnp', 'probnp'],
  },
  {
    name: 'Analisa LCS / CSF',
    icd9: '90.09',
    category: 'Laboratorium',
    aliases: ['lcs', 'csf', 'analisa cairan otak'],
  },
  {
    name: 'Analisa Cairan Pleura',
    icd9: '90.49',
    category: 'Laboratorium',
    aliases: ['cairan pleura', 'rivalta'],
  },
  {
    name: 'CT-Scan Thorax',
    icd9: '87.41',
    category: 'Radiologi',
    aliases: ['ct thorax', 'hrct', 'ct dada'],
  },
  {
    name: 'CT-Scan Abdomen',
    icd9: '88.01',
    category: 'Radiologi',
    aliases: ['ct abdomen', 'ct abd', 'msct abdomen'],
  },
  {
    name: 'CT-Scan Vertebra / Spine',
    icd9: '88.38',
    category: 'Radiologi',
    aliases: ['ct spine', 'ct vertebra', 'ct servikal', 'ct lumbal'],
  },
  {
    name: 'MRI Vertebra / Spine',
    icd9: '88.93',
    category: 'Radiologi',
    aliases: ['mri spine', 'mri vertebra', 'mri lumbal', 'mri servikal'],
  },
  {
    name: 'USG Thorax / Efusi Pleura',
    icd9: '88.73',
    category: 'Radiologi',
    aliases: ['usg thorax', 'usg pleura'],
  },
  {
    name: 'TCD (Transcranial Doppler)',
    icd9: '88.71',
    category: 'Lainnya',
    aliases: ['tcd', 'transcranial doppler'],
  },
  {
    name: 'DSA (Digital Subtraction Angiography)',
    icd9: '88.41',
    category: 'Radiologi',
    aliases: ['dsa', 'angiografi serebral'],
  },
  {
    name: 'Funduskopi',
    icd9: '16.21',
    category: 'Lainnya',
    aliases: ['funduskopi', 'funduscopy', 'oftalmoskopi'],
  },
  {
    name: 'Spirometri',
    icd9: '89.37',
    category: 'Lainnya',
    aliases: ['spirometri', 'uji fungsi paru'],
  },
  {
    name: 'Holter Monitoring 24 Jam',
    icd9: '89.50',
    category: 'Lainnya',
    aliases: ['holter', 'ekg 24 jam'],
  },
  {
    name: 'Treadmill Test (ETT)',
    icd9: '89.41',
    category: 'Lainnya',
    aliases: ['treadmill', 'ett'],
  },
  {
    name: 'Cor Angiografi (CAG / PCI)',
    icd9: '88.55',
    category: 'Lainnya',
    aliases: ['cag', 'cor angiografi', 'kateterisasi jantung'],
  },
  {
    name: 'Torakosentesis / Punksi Pleura',
    icd9: '34.91',
    category: 'Lainnya',
    aliases: ['punksi pleura', 'torakosentesis'],
  },
  {
    name: 'Bronkoskopi',
    icd9: '33.22',
    category: 'Lainnya',
    aliases: ['bronkoskopi'],
  },
  {
    name: 'Endoskopi / EGD',
    icd9: '45.13',
    category: 'Lainnya',
    aliases: ['egd', 'endoskopi', 'gastroskopi'],
  },
  {
    name: 'Kolonoskopi',
    icd9: '45.23',
    category: 'Lainnya',
    aliases: ['kolonoskopi', 'colonoscopy'],
  },
  {
    name: 'Konsul Spesialis / Rawat Bersama (Raber)',
    icd9: '89.07',
    category: 'Lainnya',
    aliases: ['konsul', 'raber', 'rawat bersama', 'konsultasi'],
  },

  // Prosedur Diagnostik & Konsul
  {
    name: 'EKG 12 Lead',
    icd9: '89.52',
    category: 'Lainnya',
    aliases: ['ekg', 'ecg', 'rekam jantung'],
  },
  {
    name: 'EEG (Elektroensefalografi)',
    icd9: '89.14',
    category: 'Lainnya',
    aliases: ['eeg', 'rekam otak'],
  },
  {
    name: 'EMG / NCV (Elektromiografi)',
    icd9: '93.08',
    category: 'Lainnya',
    aliases: ['emg', 'ncv', 'kecepatan hantar saraf'],
  },
  {
    name: 'Echocardiografi (TTE)',
    icd9: '88.72',
    category: 'Lainnya',
    aliases: ['echo', 'usg jantung'],
  },
  {
    name: 'Lumbal Pungsi (LP)',
    icd9: '03.31',
    category: 'Lainnya',
    aliases: ['lp', 'lumbal pungsi', 'pungsi lumbal', 'lumbar puncture'],
  },
  {
    name: 'Pemasangan NGT',
    icd9: '96.07',
    category: 'Lainnya',
    aliases: ['pasang ngt', 'selang makan', 'ngt'],
  },
  {
    name: 'Pemasangan Kateter Urin',
    icd9: '57.94',
    category: 'Lainnya',
    aliases: ['pasang dc', 'dower catheter', 'foley catheter', 'kateter'],
  },
  {
    name: 'Fisioterapi Motorik & Rehabilitasi',
    icd9: '93.11',
    category: 'Non-Farmakologi',
    aliases: ['rehab', 'ft', 'fisioterapi', 'rom'],
  },
  {
    name: 'Raber Pulmonologi (dr. Sp.P)',
    icd9: 'Konsul',
    category: 'Diagnostik',
    aliases: ['raber paru', 'konsul paru', 'sp p', 'pulmo', 'sp.p'],
  },
  {
    name: 'Raber Penyakit Dalam (dr. Sp.PD)',
    icd9: 'Konsul',
    category: 'Diagnostik',
    aliases: ['raber ipd', 'konsul ipd', 'sp pd', 'interna', 'sp.pd'],
  },
  {
    name: 'Raber Kardiologi (dr. Sp.JP)',
    icd9: 'Konsul',
    category: 'Diagnostik',
    aliases: ['raber jantung', 'konsul jantung', 'sp jp', 'kardio', 'sp.jp'],
  },
  {
    name: 'Raber Bedah Saraf (dr. Sp.BS)',
    icd9: 'Konsul',
    category: 'Diagnostik',
    aliases: ['raber bs', 'konsul bedah saraf', 'sp bs', 'sp.bs'],
  },
  {
    name: 'Raber Gizi Klinis (dr. Sp.GK)',
    icd9: 'Konsul',
    category: 'Diagnostik',
    aliases: ['raber gizi', 'konsul gizi', 'sp gk', 'sp.gk', 'nutrisi'],
  },
]

export const STANDARD_DIAGNOSES: StandardDiagnosis[] = [
  // Neurologi
  {
    name: 'Stroke Iskemik Akut (Cerebral Infarction)',
    icd10: 'I63.9',
    category: 'Neurologi',
    aliases: ['cv', 'cva', 'cva infark', 'cva infark akut', 'stroke iskemik', 'infark serebri', 'snh', 'stroke non hemoragik', 'ischemic stroke', 'trombotik', 'cva trombotik'],
  },
  {
    name: 'Stroke Iskemik Emboli (Cerebral Embolism)',
    icd10: 'I63.4',
    category: 'Neurologi',
    aliases: ['cva emboli', 'stroke emboli', 'emboli serebri'],
  },
  {
    name: 'Perdarahan Intraserebral (ICH / Stroke Hemoragik)',
    icd10: 'I61.9',
    category: 'Neurologi',
    aliases: ['ich', 'cva bleeding', 'cva ich', 'stroke hemoragik', 'sh', 'perdarahan intraserebral', 'intracerebral hemorrhage'],
  },
  {
    name: 'Perdarahan Subaraknoid (SAH)',
    icd10: 'I60.9',
    category: 'Neurologi',
    aliases: ['sah', 'cva sah', 'subarachnoid hemorrhage', 'perdarahan subaraknoid'],
  },
  {
    name: 'Transient Ischemic Attack (TIA)',
    icd10: 'G45.9',
    category: 'Neurologi',
    aliases: ['tia', 'cva tia', 'transient ischemic attack'],
  },
  {
    name: 'Epilepsi & Bangkitan Kejang Simtomatik',
    icd10: 'G40.9',
    category: 'Neurologi',
    aliases: ['kejang', 'epilepsi', 'seizure', 'bangkitan', 'konvulsi'],
  },
  {
    name: 'Status Epileptikus',
    icd10: 'G41.9',
    category: 'Neurologi',
    aliases: ['status epileptikus', 'kejang berulang', 'status convulsive'],
  },
  {
    name: 'Cephalgia / Tension Type Headache',
    icd10: 'G44.2',
    category: 'Neurologi',
    aliases: ['cephalgia', 'sakit kepala', 'nyeri kepala', 'tth', 'tension headache'],
  },
  {
    name: 'Migraine tanpa Aura / dengan Aura',
    icd10: 'G43.9',
    category: 'Neurologi',
    aliases: ['migraine', 'migren', 'sakit kepala sebelah'],
  },
  {
    name: 'Trigeminal Neuralgia',
    icd10: 'G50.0',
    category: 'Neurologi',
    aliases: ['trigeminal', 'tic douloureux', 'neuralgia trigeminal'],
  },
  {
    name: 'Vertigo Perifer (BPPV / Vestibulopati)',
    icd10: 'H81.1',
    category: 'Neurologi',
    aliases: ['vertigo', 'bppv', 'pusing berputar', 'vestibulopati'],
  },
  {
    name: 'Vertigo Sentral',
    icd10: 'H81.4',
    category: 'Neurologi',
    aliases: ['vertigo sentral', 'central vertigo', 'vertigo central'],
  },
  {
    name: 'Bells Palsy (Paresis N. VII Perifer)',
    icd10: 'G51.0',
    category: 'Neurologi',
    aliases: ['bells palsy', 'bell palsy', 'n vii', 'fasialis perifer', 'merot', 'paresis fasialis'],
  },
  {
    name: 'Ensefalopati Metabolik / Toksik',
    icd10: 'G93.4',
    category: 'Neurologi',
    aliases: ['ensefalopati', 'metabolic encephalopathy', 'penurunan kesadaran ec metabolik', 'doc ec metabolik'],
  },
  {
    name: 'Ensefalopati Hipoksik Iskemik (HIE)',
    icd10: 'G93.1',
    category: 'Neurologi',
    aliases: ['hie', 'hypoxic encephalopathy', 'ensefalopati hipoksik', 'post rosc'],
  },
  {
    name: 'Meningitis / Meningoensefalitis',
    icd10: 'G00.9',
    category: 'Neurologi',
    aliases: ['meningitis', 'meningoensefalitis', 'infeksi ssp', 'radang selaput otak'],
  },
  {
    name: 'Spondilosis Lumbal / HNP (Hernia Nukleus Pulposus)',
    icd10: 'M51.2',
    category: 'Neurologi',
    aliases: ['hnp', 'spondilosis', 'lbp', 'ischialgia', 'nyeri pinggang'],
  },
  {
    name: 'Spondilosis Servikal / Radikulopati Servikal',
    icd10: 'M47.8',
    category: 'Neurologi',
    aliases: ['spondilosis servikal', 'radikulopati', 'cervical root syndrome', 'nyeri leher'],
  },
  {
    name: 'Guillain-Barre Syndrome (GBS)',
    icd10: 'G61.0',
    category: 'Neurologi',
    aliases: ['gbs', 'guillain barre', 'polineuropati akut'],
  },
  {
    name: 'Myasthenia Gravis',
    icd10: 'G70.0',
    category: 'Neurologi',
    aliases: ['myasthenia', 'mg', 'ptodid', 'kelemahan otot'],
  },
  {
    name: 'SOL Intrakranial (Space Occupying Lesion)',
    icd10: 'D49.6',
    category: 'Neurologi',
    aliases: ['sol', 'tumor otak', 'massa intrakranial', 'brain tumor'],
  },
  {
    name: 'Polineuropati Diabetik',
    icd10: 'G63.2',
    category: 'Neurologi',
    aliases: ['polineuropati', 'neuropati diabetik', 'kebas baal dm'],
  },
  {
    name: 'Carpal Tunnel Syndrome (CTS)',
    icd10: 'G56.0',
    category: 'Neurologi',
    aliases: ['cts', 'carpal tunnel', 'kebas tangan'],
  },
  {
    name: 'Parkinson Disease',
    icd10: 'G20',
    category: 'Neurologi',
    aliases: ['parkinson', 'tremor parkinson', 'parkinsonism'],
  },
  {
    name: 'Penurunan Kesadaran (Loss / Decrease of Consciousness)',
    icd10: 'R40.2',
    category: 'Neurologi',
    aliases: ['doc', 'penurunan kesadaran', 'tidak sadar', 'soporous', 'koma', 'somnolen'],
  },

  // Komorbiditas Umum & Penyakit Dalam
  {
    name: 'Pneumonia Aspirasi',
    icd10: 'J69.0',
    category: 'IPD',
    aliases: ['pneumonia aspirasi', 'aspirasi pneumonia', 'aspirasi'],
  },
  {
    name: 'Pneumonia / CAP (Community Acquired Pneumonia)',
    icd10: 'J18.9',
    category: 'IPD',
    aliases: ['pneumonia', 'cap', 'hap', 'infeksi paru', 'ronkhi basah'],
  },
  {
    name: 'Hipertensi Grade 1-2 / Urgency',
    icd10: 'I10',
    category: 'IPD',
    aliases: ['hipertensi', 'ht', 'ht urgency', 'hypertension', 'tekanan darah tinggi'],
  },
  {
    name: 'Hipertensi Emergency / Krisis Hipertensi',
    icd10: 'I16.9',
    category: 'IPD',
    aliases: ['ht emergency', 'krisis hipertensi', 'hipertensi emergensi'],
  },
  {
    name: 'Diabetes Melitus Tipe 2 (T2DM)',
    icd10: 'E11.9',
    category: 'IPD',
    aliases: ['dm', 'dm tipe 2', 't2dm', 'kencing manis', 'diabetes'],
  },
  {
    name: 'Dislipidemia',
    icd10: 'E78.5',
    category: 'IPD',
    aliases: ['dislipid', 'kolesterol tinggi', 'hiperkolesterolemia'],
  },
  {
    name: 'Chronic Kidney Disease (CKD)',
    icd10: 'N18.9',
    category: 'IPD',
    aliases: ['ckd', 'gagal ginjal kronik', 'ggk', 'crf'],
  },
  {
    name: 'Hipokalemia',
    icd10: 'E87.6',
    category: 'IPD',
    aliases: ['hipokalemia', 'kalium rendah', 'k rendah'],
  },
  {
    name: 'Hiponatremia',
    icd10: 'E87.1',
    category: 'IPD',
    aliases: ['hiponatremia', 'natrium rendah', 'na rendah'],
  },
  {
    name: 'Dispepsia / Gastritis Akut',
    icd10: 'K30',
    category: 'IPD',
    aliases: ['dispepsia', 'gastritis', 'maag', 'mual muntah', 'heartburn'],
  },
  {
    name: 'Gagal Jantung Kongestif (CHF)',
    icd10: 'I50.9',
    category: 'Kardiologi',
    aliases: ['chf', 'gagal jantung', 'heart failure', 'decomp'],
  },
  {
    name: 'Atrial Fibrilasi (AF)',
    icd10: 'I48.9',
    category: 'Kardiologi',
    aliases: ['af', 'atrial fibrilasi', 'aritmia af'],
  },
  {
    name: 'Perdarahan Saluran Cerna Atas (SCBA)',
    icd10: 'K92.2',
    category: 'IPD',
    aliases: ['scba', 'hematemesis', 'melena', 'perdarahan lambung'],
  },
  {
    name: 'Sepsis',
    icd10: 'A41.9',
    category: 'IPD',
    aliases: ['sepsis', 'syok sepsis', 'bakteremia'],
  },
]

/**
 * Ekstraksi awalan rute klinis (Inj., PO, Tab., Drip, Inf., IVFD)
 */
export function extractRoutePrefix(query: string): { routePrefix: string; drugQuery: string } {
  const match = query.match(/^(inj\.?|po\.?|tab\.?|drip|inf\.?|ivfd)\s*(.*)$/i)
  if (match) {
    const rawPrefix = match[1].toLowerCase().replace(/\.$/, '')
    let normalized = 'Inj.'
    if (rawPrefix === 'po') normalized = 'PO'
    else if (rawPrefix === 'tab') normalized = 'Tab.'
    else if (rawPrefix === 'drip') normalized = 'Drip'
    else if (rawPrefix === 'inf') normalized = 'Inf.'
    else if (rawPrefix === 'ivfd') normalized = 'IVFD'
    return { routePrefix: normalized, drugQuery: match[2].trim() }
  }
  return { routePrefix: '', drugQuery: query.trim() }
}

type RawDrugTuple = [
  string,
  string[],
  string[]?,
  StandardDrug['route']?,
  FornasStatus?,
  string?,
]

let fullDrugsCache: StandardDrug[] | null = null
let fullDrugsPromise: Promise<boolean> | null = null

export function ensureFullDrugsLoaded(): Promise<boolean> {
  if (fullDrugsCache) return Promise.resolve(false)
  if (!fullDrugsPromise) {
    fullDrugsPromise = fetch('/drugs/drugs.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((data: RawDrugTuple[]) => {
        if (Array.isArray(data) && data.length > 0) {
          fullDrugsCache = data.map(([name, commonDosages, aliases, route, fornas, fornasNote]) => ({
            name,
            category: 'Farmakologi' as const,
            commonDosages: commonDosages || [],
            aliases,
            route,
            fornas,
            fornasNote,
          }))
          return true
        }
        return false
      })
      .catch(() => false)
  }
  return fullDrugsPromise
}

function getAllAvailableDrugs(): StandardDrug[] {
  if (!fullDrugsCache || fullDrugsCache.length === 0) return STANDARD_DRUGS
  const seen = new Set(STANDARD_DRUGS.map((d) => d.name.toLowerCase()))
  const merged = [...STANDARD_DRUGS]
  for (const d of fullDrugsCache) {
    if (!seen.has(d.name.toLowerCase())) {
      seen.add(d.name.toLowerCase())
      merged.push(d)
    }
  }
  return merged
}

/**
 * Pencarian prediktif obat standar Fornas & terapi suportif
 */
export function searchStandardDrugs(query: string, limit = 6): StandardDrug[] {
  const { routePrefix, drugQuery } = extractRoutePrefix(query)
  const q = drugQuery.toLowerCase()
  const pool = getAllAvailableDrugs()

  // Jika query murni hanya awalan rute (misal "Inj. " atau "PO " atau "Drip ")
  if (!q && routePrefix) {
    if (routePrefix === 'Inj.' || routePrefix === 'Drip') {
      return pool.filter((d) => d.route === 'iv' || d.commonDosages.some((dos) => /iv|drip|amp|vial/i.test(dos))).slice(0, limit)
    }
    if (routePrefix === 'PO' || routePrefix === 'Tab.') {
      return pool.filter((d) => d.route === 'oral' || d.commonDosages.some((dos) => /po|tab|kapsul/i.test(dos))).slice(0, limit)
    }
    if (routePrefix === 'Inf.' || routePrefix === 'IVFD') {
      return pool.filter((d) => d.name.includes('Infus') || d.name.includes('NaCl') || d.name.includes('Asering') || d.name.includes('RL') || d.name.includes('Manitol')).slice(0, limit)
    }
  }

  if (!q) return []

  return pool.filter((d) => {
    if (d.name.toLowerCase().includes(q)) return true
    if (d.aliases?.some((a) => {
      const al = a.toLowerCase()
      return al.includes(q) || (al.length >= 3 && q.startsWith(al))
    })) return true
    return false
  }).slice(0, limit)
}

/**
 * Cek status Fornas obat dari daftar lokal (untuk peringatan ringan non-strict pada pasien BPJS).
 */
export function lookupDrugFornasInfo(rawName: string): { name: string; fornas: FornasStatus; note?: string } | null {
  const { drugQuery } = extractRoutePrefix(rawName.trim())
  const norm = drugQuery.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim()
  if (!norm || norm.length < 3) return null
  const pool = getAllAvailableDrugs()
  const match = pool.find((d) => {
    const dNorm = d.name.toLowerCase().replace(/\s*\([^)]*\)/g, '').trim()
    if (dNorm === norm || norm.includes(dNorm) || (dNorm.length >= 4 && dNorm.includes(norm))) return true
    return Boolean(d.aliases?.some((a) => a.length >= 3 && (a.toLowerCase() === norm || norm.includes(a.toLowerCase()))))
  })
  if (!match || match.category === 'Non-Farmakologi') return null
  return {
    name: match.name,
    fornas: match.fornas || 'ya',
    note: match.fornasNote,
  }
}

type RawIcd10Tuple = [string, string, string?]
type RawIcd9Tuple = [string, string]

let fullIcd10Cache: RawIcd10Tuple[] | null = null
let fullIcd10Promise: Promise<boolean> | null = null
let fullIcd9Cache: RawIcd9Tuple[] | null = null
let fullIcd9Promise: Promise<boolean> | null = null

export function ensureFullIcd10Loaded(): Promise<boolean> {
  if (fullIcd10Cache) return Promise.resolve(false)
  if (!fullIcd10Promise) {
    fullIcd10Promise = fetch('/icd/icd10.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((data: RawIcd10Tuple[]) => {
        if (Array.isArray(data) && data.length > 0) {
          fullIcd10Cache = data
          return true
        }
        return false
      })
      .catch(() => false)
  }
  return fullIcd10Promise
}

export function ensureFullIcd9Loaded(): Promise<boolean> {
  if (fullIcd9Cache) return Promise.resolve(false)
  if (!fullIcd9Promise) {
    fullIcd9Promise = fetch('/icd/icd9.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((data: RawIcd9Tuple[]) => {
        if (Array.isArray(data) && data.length > 0) {
          fullIcd9Cache = data
          return true
        }
        return false
      })
      .catch(() => false)
  }
  return fullIcd9Promise
}

/**
 * Pencarian prediktif tindakan & pemeriksaan penunjang (ICD-9-CM)
 */
export function searchStandardProcedures(
  query: string,
  categoryFilter?: 'Laboratorium' | 'Radiologi' | 'Lainnya',
  limit = 6
): StandardProcedure[] {
  const q = query.trim().toLowerCase()
  if (!q) return []

  const curated = STANDARD_PROCEDURES.filter((p) => {
    if (categoryFilter && p.category !== categoryFilter && p.category !== 'Lainnya') {
      return false
    }
    if (p.name.toLowerCase().includes(q)) return true
    if (p.icd9.toLowerCase().includes(q)) return true
    if (p.aliases?.some((a) => a.toLowerCase().includes(q) || q.includes(a.toLowerCase()))) return true
    return false
  }).slice(0, limit)

  if (curated.length >= limit || !fullIcd9Cache) return curated

  const seenNames = new Set(curated.map((c) => c.name.toLowerCase()))
  const extra: StandardProcedure[] = []
  for (let i = 0; i < fullIcd9Cache.length && curated.length + extra.length < limit; i++) {
    const [code, name] = fullIcd9Cache[i]
    if (seenNames.has(name.toLowerCase())) continue
    if (code.toLowerCase().includes(q) || name.toLowerCase().includes(q)) {
      seenNames.add(name.toLowerCase())
      extra.push({ name, icd9: code, category: 'Lainnya' })
    }
  }
  return [...curated, ...extra]
}

/**
 * Pencarian prediktif diagnosis standar (ICD-10)
 */
export function searchStandardDiagnoses(query: string, limit = 6): StandardDiagnosis[] {
  const q = query.trim().toLowerCase()
  if (!q) return []

  const curated = STANDARD_DIAGNOSES.filter((d) => {
    if (d.name.toLowerCase().includes(q)) return true
    if (d.icd10.toLowerCase().includes(q)) return true
    if (d.aliases?.some((a) => a.toLowerCase().includes(q) || q.includes(a.toLowerCase()))) return true
    return false
  }).slice(0, limit)

  if (curated.length >= limit || !fullIcd10Cache) return curated

  const seenCodes = new Set(curated.map((c) => c.icd10.toLowerCase()))
  const extra: StandardDiagnosis[] = []
  for (let i = 0; i < fullIcd10Cache.length && curated.length + extra.length < limit; i++) {
    const [code, nameId, nameEn] = fullIcd10Cache[i]
    if (seenCodes.has(code.toLowerCase())) continue
    const matchCode = code.toLowerCase().includes(q)
    const matchId = nameId.toLowerCase().includes(q)
    const matchEn = nameEn ? nameEn.toLowerCase().includes(q) : false
    if (matchCode || matchId || matchEn) {
      seenCodes.add(code.toLowerCase())
      const displayName = matchEn && !matchId && nameEn ? nameEn : nameId
      extra.push({ name: displayName, icd10: code, category: 'Lainnya' })
    }
  }
  return [...curated, ...extra]
}

function cleanClinicalMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\(\s*\?\s*\)|\?/g, ' ')
    .replace(/^(?:wd|dd|susp\.?|suspect|curiga)\s*[:/]?\s*/i, '')
    .replace(/\b(?:dt|ec|et\s*causa)\b.*$/i, '')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Mencocokkan nama diagnosis dengan kamus ICD-10 lokal secara otomatis (tanpa AI).
 */
export function resolveIcd10(rawDiagnosis: string): string {
  if (!rawDiagnosis || !rawDiagnosis.trim()) return ''
  const fullNorm = rawDiagnosis.toLowerCase().replace(/\(\s*\?\s*\)|\?/g, ' ').replace(/\s+/g, ' ').trim()
  const primaryNorm = cleanClinicalMatchText(rawDiagnosis)

  // 1. Cek kecocokan persis (prioritaskan diagnosis utama sebelum "dt"/"ec")
  for (const candidate of [primaryNorm, fullNorm]) {
    if (!candidate) continue
    for (const d of STANDARD_DIAGNOSES) {
      if (d.name.toLowerCase() === candidate) return d.icd10
      if (d.aliases?.some((a) => a.toLowerCase() === candidate)) return d.icd10
    }
  }

  // 2. Cek kecocokan kata utuh terpanjang di dalam teks diagnosis
  let bestCode = ''
  let bestLen = 0
  for (const candidate of [primaryNorm, fullNorm]) {
    if (!candidate) continue
    for (const d of STANDARD_DIAGNOSES) {
      const terms = [d.name, ...(d.aliases || [])]
      for (const term of terms) {
        const t = term.toLowerCase().trim()
        if (t.length < 2 || t.length <= bestLen) continue
        const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (new RegExp(`(?:^|\\s|/)${escaped}(?:$|\\s|/)`, 'i').test(candidate)) {
          bestCode = d.icd10
          bestLen = t.length
        }
      }
    }
    if (bestCode) return bestCode
  }

  return ''
}

/**
 * Mencocokkan nama prosedur/pemeriksaan dengan kamus ICD-9-CM lokal secara otomatis (tanpa AI).
 */
export function resolveIcd9(rawProcedure: string): string {
  if (!rawProcedure || !rawProcedure.trim()) return ''
  const norm = rawProcedure.toLowerCase().replace(/\s*\[\d+(?:\.\d+)?\]\s*/g, '').replace(/\s+/g, ' ').trim()
  if (!norm) return ''

  for (const p of STANDARD_PROCEDURES) {
    if (p.name.toLowerCase() === norm) return p.icd9
    if (p.aliases?.some((a) => a.toLowerCase() === norm)) return p.icd9
  }

  let bestCode = ''
  let bestLen = 0
  for (const p of STANDARD_PROCEDURES) {
    const terms = [p.name, ...(p.aliases || [])]
    for (const term of terms) {
      const t = term.toLowerCase().trim()
      if (t.length < 2 || t.length <= bestLen) continue
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`(?:^|\\s|/)${escaped}(?:$|\\s|/)`, 'i').test(norm)) {
        bestCode = p.icd9
        bestLen = t.length
      }
    }
  }
  return bestCode
}

export interface StandardComplaint {
  name: string
  aliases?: string[]
}

export const STANDARD_COMPLAINTS: StandardComplaint[] = [
  { name: 'pusing berputar', aliases: ['vertigo', 'pusing muter', 'kliyengan berputar'] },
  { name: 'mual', aliases: ['enek', 'mau muntah', 'nausea'] },
  { name: 'muntah', aliases: ['vomit', 'emesis', 'gumoh'] },
  { name: 'lemah badan separuh kanan', aliases: ['hemiparesis kanan', 'lemah kanan', 'lumpuh kanan', 'badan separuh kanan', 'hemi kanan'] },
  { name: 'lemah badan separuh kiri', aliases: ['hemiparesis kiri', 'lemah kiri', 'lumpuh kiri', 'badan separuh kiri', 'hemi kiri'] },
  { name: 'lemah badan separuh', aliases: ['hemiparese', 'hemiparesis', 'lemas separuh', 'lumpuh separuh'] },
  { name: 'pelo', aliases: ['bicara pelo', 'disartria', 'cadel', 'bicara tidak jelas', 'lidah kaku'] },
  { name: 'merot', aliases: ['mulut merot', 'mulut mencong', 'mencong', 'wajah miring', 'muka mencong'] },
  { name: 'nyeri kepala', aliases: ['sakit kepala', 'cephalgia', 'pusing', 'kepala cekot-cekot'] },
  { name: 'demam', aliases: ['panas', 'febris', 'meriang', 'badan hangat', 'menggigil'] },
  { name: 'sesak nafas', aliases: ['sesak', 'dyspnea', 'engap', 'megap-megap'] },
  { name: 'kejang', aliases: ['kelojotan', 'konvulsi', 'step', 'seizure'] },
  { name: 'penurunan kesadaran', aliases: ['tidak sadar', 'pingsan', 'tidur terus', 'somnolen', 'koma', 'apatis'] },
  { name: 'kebas separuh kanan', aliases: ['kesemutan kanan', 'baal kanan', 'hemihipestesi kanan'] },
  { name: 'kebas separuh kiri', aliases: ['kesemutan kiri', 'baal kiri', 'hemihipestesi kiri'] },
  { name: 'kebas / kesemutan', aliases: ['baal', 'tebal', 'kesemutan', 'mati rasa'] },
  { name: 'susah menelan', aliases: ['disfagia', 'tersedak', 'sulit menelan', 'sakit menelan'] },
  { name: 'tersedak', aliases: ['keselek', 'choking'] },
  { name: 'kaku kuduk', aliases: ['leher kaku', 'meningeal sign'] },
  { name: 'nyeri dada', aliases: ['dada sesak', 'dada ampeg', 'angina', 'chest pain'] },
  { name: 'nyeri perut', aliases: ['sakit perut', 'nyeri ulu hati', 'epigastrium', 'kram perut'] },
  { name: 'BAB belum', aliases: ['belum bab', 'konstipasi', 'sembelit', 'susah bab'] },
  { name: 'BAB hitam / melena', aliases: ['melena', 'bab darah', 'berak darah', 'tinja hitam'] },
  { name: 'muntah darah', aliases: ['hematemesis', 'muntah kopi'] },
  { name: 'diare', aliases: ['mencret', 'bab cair', 'bab encer'] },
  { name: 'batuk', aliases: ['tussis', 'batuk dahak', 'batuk kering'] },
  { name: 'batuk darah', aliases: ['hemoptoe', 'dahak darah'] },
  { name: 'bengkak kedua kaki', aliases: ['edema tungkai', 'kaki bengkak', 'kaki gemuk'] },
  { name: 'sulit tidur', aliases: ['insomnia', 'gelisah malam', 'tidak bisa tidur'] },
  { name: 'cegukan', aliases: ['singultus', 'hiccup'] },
  { name: 'nyeri pinggang', aliases: ['lboy', 'low back pain', 'boyok', 'encok'] },
  { name: 'gelisah', aliases: ['gaduh gelisah', 'ngamuk', 'disorientasi', 'delirium'] },
  { name: 'pandangan ganda / diplopia', aliases: ['diplopia', 'melihat dobel', 'kabur'] },
]

/**
 * Pencarian prediktif keluhan klinis harian visite
 */
export function searchStandardComplaints(query: string, limit = 6): StandardComplaint[] {
  const q = query.trim().toLowerCase()
  if (!q) {
    return STANDARD_COMPLAINTS.slice(0, limit)
  }

  const results: StandardComplaint[] = []
  for (const item of STANDARD_COMPLAINTS) {
    if (item.name.toLowerCase().includes(q) || item.aliases?.some((a) => a.includes(q))) {
      results.push(item)
      if (results.length >= limit) break
    }
  }
  return results
}
