/* Built-in rules: merchant keywords -> category. Generic on purpose: chains, brands and words that say what a
   business is. Text is matched in upper case with accents removed (ZÜRICH -> ZURICH, CAFÉ -> CAFE), first match wins.
   Each rule: [pattern, merchant name or null, category, subcategory, flags] - flags: f = fixed cost, o = online. */
(function (root) {
  'use strict';
  const RENT = 'Rent & utilities', GROC = 'Groceries', EAT = 'Eating & drinking out', TRAVEL = 'Travel';
  const CAR = 'Car', TRANS = 'Public transport & rides', HEALTH = 'Health & insurance', SHOP = 'Shopping';
  const SPORT = 'Sports & fitness', FUN = 'Leisure & events', CARE = 'Personal care', SUBS = 'Phone & subscriptions';
  const P2P = 'Friends & family', FEES = 'Fees & taxes', OTHER = 'Other', PAID = 'Paid back to you';

  const RULES = [
    // ---- fuel and charging first: station names often carry a supermarket's or a shop's name too
    ['COOP TANKSTELLE|COOP PRONTO TANKSTELLE|COOP MINERALOEL', 'Coop fuel station', CAR, 'Fuel', ''],
    ['MIGROL\\b', 'Migrol', CAR, 'Fuel', ''],
    ['TANKSTELLE|TANKSTATION|\\bSHELL\\b|\\bESSO\\b|\\bAVIA\\b|\\bARAL\\b|\\bAGIP\\b|\\bENI\\b|\\bTOTAL\\b|TOTALENERGIES|TAMOIL|AGROLA|\\bSOCAR\\b|' +
      'RUEDI RUSSEL|\\bOMV\\b|\\bJET\\b|\\bREPSOL\\b|\\bCEPSA\\b|\\bGALP\\b|\\bQ8\\b|\\bORLEN\\b|\\bBP\\b|TEXACO|CHEVRON|EXXON|CIRCLE K|' +
      'ITALIANA PETROLI|PETROL STATION|CARBURANT|STATION[- ]SERVICE|ESTACION DE SERVICIO|E DE SERVICIO|AREA DE SERVICIO|GAS STATION|' +
      'DISTRIBUTORE|AUTO POSTO|POSTO DE COMBUST|\\bTS\\b|\\bBFT[- ]|\\bHEM\\b|MOLGROUP|\\bOIL\\b|MINERALOEL|MINERALOL|PETROL\\b|\\bGULF\\b(?! AIR)', null, CAR, 'Fuel', ''],
    ['IONITY|SWISSCHARGE|EVPASS|E-?MOBILIT|EMOBILITY|TESLA SUPERCHARG|CHARGEPOINT|PLUGSURFING|FASTNED|LADESTATION|LADESAULE|' +
      'LADESAEULE|ILLWERKE|EV CHARGING|GOFAST|ELECTRA CHARG|\\bENBW\\b', null, CAR, 'Fuel', ''],
    // drugstores and electronics chains whose names contain MARKT, before the grocery words
    ['DM-?DROGERIE|\\bDM DROGERIE|ROSSMANN|DROGERIE MARKT|\\bBUDNI', null, CARE, 'Drugstore & cosmetics', ''],
    ['MEDIA ?MARKT|\\bSATURN\\b', null, SHOP, 'Electronics & home', ''],

    // ---- health
    ['ASSURA|\\bKPT\\b|\\bCSS\\b|HELSANA|SWICA|SANITAS(?! TROESCH)|^CONCORDIA\\b(?! ?(BAR|HOTEL|RESTAURANT|CAFE|BISTRO))|VISANA|GROUPE MUTUEL|SYMPANY|ATUPRI|\\bOKK\\b|\\bOEKK\\b|\\bEGK\\b|' +
      'AQUILANA|KRANKENKASSE|KRANKENVERSICHERUNG|TECHNIKER KRANKEN|\\bAOK\\b|\\bBARMER\\b|\\bDAK[- ]GESUNDHEIT|HEALTH INSURANCE',
      null, HEALTH, 'Health insurance', 'f'],
    ['BALOISE|\\bAXA\\b|MOBILIAR|ZURICH VERSICHERUNG|ZUERICH VERSICHERUNG|ZURICH INSURANCE|^HELVETIA\\b(?! ?(BAR|HOTEL|RESTAURANT|CAFE|BISTRO))|ALLIANZ|GENERALI|VAUDOISE|' +
      'SWISS LIFE|HUK-?COBURG|\\bERGO\\b VERSICHERUNG|RECHTSSCHUTZ|VERSICHERUNG|ASSURANCES?\\b|INSURANCE|ASSICURAZION', null, HEALTH, 'Other insurance', 'f'],
    ['APOTHEKE|PHARMACIE|PHARMACY|FARMACIA|AMAVITA|SUN ?STORE|\\bBENU\\b|COOP VITALITY|TOPPHARM|DOCMORRIS|SHOP APOTHEKE|ZUR ROSE|' +
      '\\bDR\\.? ?MAX\\b|^BOOTS\\b', null, HEALTH, 'Pharmacy', ''],
    ['FIELMANN|VISILAB|MISTER ?SPEX|APOLLO-?OPTIK|\\bOPTIK|OPTIKER|OPTICIAN|MCOPTIC|KOCHOPTIK|OTTICA', null, HEALTH, 'Optician', ''],
    ['\\bDR\\.? ?MED|^DR\\.? (?!MARTENS|OETKER)[A-Z]|ARZTPRAXIS|\\bPRAXIS\\b|ZAHNARZT|\\bDENTAL|DENTIST|KIEFERORTHOP|PHYSIO|\\bSPITAL|\\bHOSPITAL\\b|\\bKLINIK|KRANKENHAUS|' +
      '\\bCLINIC|MEDBASE|\\bMEDIX\\b|ORTHOPAD|ORTHOPAED|HAUSARZT|ARZTEKASSE|AERZTEKASSE|RADIOLOG|DERMATOLOG|PERMANENCE|OSTEOPATH|' +
      'PSYCHOTHERAP|CHIROPRA|\\bPVS\\b|HEALTH FINANCE', null, HEALTH, 'Doctors & dental', ''],

    // ---- eating out: brands
    ['UBER ?\\*? ?EATS|UBEREATS', 'Uber Eats', EAT, 'Delivery & fast food', 'o'],
    ['JUST ?EAT|\\bEAT\\.CH|LIEFERANDO|DELIVEROO|GLOVO|\\bWOLT\\b|FOODORA|SMOOD', null, EAT, 'Delivery & fast food', 'o'],
    ['MCDONALD|MC DONALD', "McDonald's", EAT, 'Delivery & fast food', ''],
    ['BURGER KING', 'Burger King', EAT, 'Delivery & fast food', ''],
    ['\\bKFC\\b|\\bSUBWAY\\b|DOMINO\'?S|PIZZA HUT|FIVE GUYS|POPEYES|TACO BELL|\\bNORDSEE\\b|DONER|DOENER|KEBAB|KEBAP|IMBISS|TAKE ?AWAY|' +
      'FOOD ?COURT|STREET ?FOOD|DEAN ?& ?DAVID|HOLY COW|PRET A MANGER|BREZELKONIG|BRETZELKONIG|BREZELKOENIG', null, EAT, 'Delivery & fast food', ''],
    ['MIGROS RESTAURANT|MIGROS GASTRONOMIE|COOP RESTAURANT|\\bMANORA\\b|\\bTIBITS\\b|\\bHILTL\\b|VAPIANO|L\'OSTERIA|BLOCK HOUSE|' +
      'HANS IM GLUCK|HANS IM GLUECK|SV RESTAURANT|SV \\(SCHWEIZ\\)|\\bZFV\\b|EUREST', null, EAT, 'Restaurants', ''],
    ['STARBUCKS|\\bTCHIBO\\b|VICAFE|DUNKIN|COSTA COFFEE|AUTOGRILL|TANK ?& ?RAST|SERWAYS|\\bSELECTA\\b|\\bMARCHE\\b', null, EAT, 'Cafés & snacks', ''],

    // ---- groceries
    ['COOP PRONTO', 'Coop Pronto', GROC, 'Supermarkets', ''],
    ['COOP BAU|BAU ?\\+ ?HOBBY', 'Coop Bau+Hobby', SHOP, 'Home & DIY', ''],
    ['\\bCOOP\\b(?! (BANK|MOBILE|REISEN))', 'Coop', GROC, 'Supermarkets', ''],
    ['MIGROLINO', 'migrolino', GROC, 'Kiosks', ''],
    ['DENNER', 'Denner', GROC, 'Supermarkets', ''],
    ['\\bMIGROS\\b(?! ?(BANK|FITNESS|KLUBSCHULE|FERIEN))', 'Migros', GROC, 'Supermarkets', ''],
    ['\\bLIDL\\b(?! (CONNECT|REISEN))', 'Lidl', GROC, 'Supermarkets', ''],
    ['\\bALDI\\b(?! ?TALK)', 'Aldi', GROC, 'Supermarkets', ''],
    ['\\bREWE\\b', 'REWE', GROC, 'Supermarkets', ''],
    ['\\bEDEKA\\b|E-CENTER', 'Edeka', GROC, 'Supermarkets', ''],
    ['\\bVOLG\\b|\\bSPAR\\b(?![- ]*(UND|\\+|&))|\\bPENNY\\b|^NETTO\\b|NETTO MARKEN|KAUFLAND|ALNATURA|HIT MARKT|MERCADONA|CARREFOUR|ESSELUNGA|\\bCONAD\\b|LECLERC|AUCHAN|' +
      'INTERMARCHE|MONOPRIX|\\bTESCO\\b|SAINSBURY|\\bASDA\\b|WAITROSE|ALBERT HEIJN|\\bBILLA\\b|\\bHOFER (DANKT|KG|FILIALE|\\d)|MPREIS|ALCAMPO|EROSKI|' +
      'CONTINENTE|PINGO DOCE|MEGA IMAGE|BIEDRONKA|ZABKA|WHOLE FOODS|TRADER JOE|SUPERMARKT|SUPERMARKET|SUPERMERCADO|SUPERMERCATO|' +
      'SUPERMARCHE|LEBENSMITTEL|GROCER|MINIMARKET|MINI MARKET|ALIMENTARI|ALIMENTACION|DORFLADEN|HOFLADEN|BIOLADEN|REFORMHAUS|' +
      'TOO GOOD TO GO|SCHECK-? ?IN|NAH UND GUT|NAHKAUF|SUPECO|CONVENIE|ALFAMART|MINI-?MARKT|MARKTKAUF', null, GROC, 'Supermarkets', ''],
    ['K-?KIOSK|\\bKIOSK\\b|^AVEC\\b|^RELAY\\b|PRESS ?& ?BOOKS|WHSMITH|LEKKERLAND|7-ELEVEN|\\bTABAK|TABACCHI|ESTANCO|SPATKAUF|SPAETKAUF',
      null, GROC, 'Kiosks', ''],
    ['LADERACH|LAEDERACH|SPRUNGLI|SPRUENGLI|METZGEREI|BOUCHERIE|KASEREI|KAESEREI|FROMAGERIE|VINOTHEK|WEINHANDLUNG|MOVENPICK WEIN|' +
      'MOEVENPICK WEIN|CHOCOLAT|FEINKOST|DELIKATESS', null, GROC, 'Food specialties', ''],

    // ---- travel
    ['BOOKING\\.COM|BOOKINGCOM', 'Booking.com', TRAVEL, 'Accommodation', 'o'],
    ['AIRBNB', 'Airbnb', TRAVEL, 'Accommodation', 'o'],
    ['HOTELS\\.COM|EXPEDIA|\\bAGODA\\b|TRIVAGO|HOSTELWORLD|INTERHOME|\\bHRS\\b', null, TRAVEL, 'Accommodation', 'o'],
    ['HERTZ|\\bAVIS\\b|EUROPCAR|\\bSIXT\\b|ENTERPRISE RENT|RENT[- ]?A[- ]?CAR|CAR RENTAL|AUTOVERMIETUNG|MIETWAGEN|RENTALCARS|GOLDCAR|' +
      'CENTAURO|RECORD ?GO|LOCAUTO|MOBILITY (CAR|GENOSS|SOCIETE)|SHARE ?NOW|ALUGUEL DE CARROS|AUTONOLEGGIO|NOLEGGIO AUTO|ALQUILER DE COCHES|' +
      'LOCATION DE VOITURE|BSP AUTO', null, TRAVEL, 'Car rental', ''],
    ['^SWISS$|SWISS INTL|SWISS INTERNATIONAL|SWISS AIR|LUFTHANSA|EUROWINGS|EASYJET|RYANAIR|WIZZ ?AIR|EDELWEISS AIR|\\bKLM\\b|AIR FRANCE|' +
      'BRITISH AIRWAYS|IBERIA|VUELING|TAP (AIR|PORTUGAL)|AUSTRIAN AIR|TURKISH AIR|EMIRATES|QATAR AIR|ETIHAD|NORWEGIAN AIR|FINNAIR|' +
      'DELTA AIR|UNITED AIR|AMERICAN AIR|\\bAIRLINES?\\b|\\bAIRWAYS\\b|GOTOGATE|ETRAVELI|EDREAMS|OPODO|KIWI\\.COM|SKYSCANNER|TRIP\\.COM|' +
      'TRIPCOM|\\bCONDOR\\b|TUIFLY|HELVETIC AIR|GULF AIR', null, TRAVEL, 'Flights', 'o'],
    ['DUTY ?FREE', null, SHOP, 'Other shops', ''],
    ['REISEBURO|REISEBUERO|TRAVEL AGENCY|LUGGAGE STORAGE|\\bE-?SIM\\b|AIRALO|HOLAFLY|REISEVERSICHERUNG|TRAVEL INSURANCE|\\bESTA\\b|\\bETIAS\\b',
      null, TRAVEL, 'Travel extras', ''],

    // ---- car
    ['PARKING|PARKHAUS|PARKPLATZ|PARKGEB|PARKUHR|PARKSCHEIN|\\bAPCOA\\b|EASYPARK|PARKMOBILE|PARKNOW|PARCHEGGIO|APARCAMIENTO|\\bPARKEN\\b|' +
      'TIEFGARAGE|CONTIPARK|Q-PARK|INTERPARKING|INDIGO PARK|ESTACIONAMENTO|STATIONNEMENT', null, CAR, 'Parking', ''],
    ['VIGNETTE|AUTOBAHN|AUTOSTRAD|AUTOPISTA|AUTOROUTE|\\bPEAGE\\b|PEDAGGIO|\\bPEAJE\\b|\\bMAUT\\b|ASFINAG|\\bTOLL\\b|VIA VERDE|TELEPASS|' +
      '\\bAPRR\\b|\\bSANEF\\b|BUNDESAMT FUR ZOLL|BUNDESAMT FUER ZOLL|EUROTUNNEL', null, CAR, 'Tolls & vignette', ''],
    ['STRASSENVERKEHRSAMT|STRASSENVERKEHRS|DIENSTABTEILUNG ?VERKE|KFZ-?STEUER|TOURING CLUB|\\bTCS\\b|\\bADAC\\b|\\bOAMTC\\b|ZULASSUNGSSTELLE|\\bDVLA\\b|PARKKARTE|' +
      'ANWOHNERPARK', null, CAR, 'Vehicle tax & permits', 'f'],
    ['\\bBUSSE\\b|BUSSGELD|ORDNUNGSBUSSE|KANTONSPOLIZEI|STADTPOLIZEI|POLIZEI|ORDNUNGSAMT|\\bMULTA\\b|\\bAMENDE\\b', null, CAR, 'Traffic fines', ''],
    ['\\bGARAGE\\b|AUTOHAUS|CARROSSERIE|KAROSSERIE|\\bPNEU|\\bREIFEN|\\bATU\\b|A\\.T\\.U|AUTO ?SERVICE|AUTOWERKSTATT|\\bKFZ\\b|CAR ?WASH|' +
      'WASCHANLAGE|WASCHSTRASSE|AUTOWASCH|\\bTUV\\b|\\bTUEV\\b|\\bDEKRA\\b|\\bAMAG\\b|EMIL FREY|MOTORFAHRZEUGKONTROLLE', null, CAR, 'Service & repairs', ''],

    // ---- public transport and rides
    ['\\bSBB\\b|SBB CFF|\\bZVV\\b|\\bVBZ\\b|\\bBLS\\b|POSTAUTO|\\bTPG\\b|BERNMOBIL|\\bBVB\\b|\\bRHB\\b|RHATISCHE BAHN|SWISSPASS|HALBTAX|' +
      'DEUTSCHE BAHN|\\bDB (FERNVERKEHR|VERTRIEB|BAHN|REGIO)|DBVERTRIEB|\\bBVG\\b|\\bMVG\\b|\\bMVV\\b|\\bHVV\\b|\\bVRR\\b|\\bKVB\\b|\\bRMV\\b|' +
      '\\bVVS\\b|DEUTSCHLANDTICKET|FLIXBUS|FLIXTRAIN|\\bOBB\\b|\\bOEBB\\b|WIENER LINIEN|\\bSNCF\\b|\\bRATP\\b|TRENITALIA|ITALO TRENO|\\bRENFE\\b|' +
      '\\bTFL\\b|TRANSPORT FOR LONDON|NATIONAL RAIL|EUROSTAR|TRAINLINE|\\bOMIO\\b|METROREX|METRORIO|\\bMETRO (DE|DO|DI)\\b|U-BAHN|S-BAHN|' +
      'TRAMWAY|\\bBUS\\b|FAIRTIQ|VERKEHRSBETRIEBE|VERKEHRSVERBUND|VERKEHRSGESELLSCHAFT|STADTBUS|BLABLACAR', null, TRANS, 'Public transport', ''],
    ['\\bUBER\\b|\\bBOLT\\b|BOLT\\.EU|\\bLYFT\\b|FREE ?NOW|\\bGRAB\\b|\\bTAXI|CABIFY|\\bGETT\\b|HEETCH|\\bCAREEM\\b', null, TRANS, 'Taxi & ride-hailing', ''],
    ['\\bLIME\\b|\\bTIER\\b|\\bVOI\\b|PUBLIBIKE|NEXTBIKE|DONKEY REPUBLIC|\\bDOTT\\b(?!\\.)|CALL A BIKE|BICING|VELIB|SANTANDER CYCLES|TEMBICI|' +
      'PICK-E-BIKE', null, TRANS, 'Scooters & bikes', ''],

    // ---- sports
    ['IRONMAN|CHALLENGE FAMILY|MARATHON|TRIATHLON|DATASPORT|RACE ?RESULT|NJUKO|MYRACE|STARTGELD|RACE ENTRY|SPARTAN RACE|GRAN ?FONDO',
      null, SPORT, 'Race entries', 'o'],
    ['DECATHLON|INTERSPORT|SPORTXX|OCHSNER SPORT|\\bTRANSA\\b|BACHLI|BAECHLI|BERGSPORT|SPORTSCHECK|SPORT ?2000|SPORTSDIRECT|JD SPORTS|' +
      'FOOT LOCKER|BIKE24|BIKE-?DISCOUNT|BIKE-?COMPONENTS|ROSE BIKES|VELOPLUS|\\bVELO\\b|FAHRRAD|BIKE ?SHOP|BIKEWORLD|TRADEINN|WIGGLE|' +
      'CHAIN ?REACTION|\\bRAPHA\\b|GARMIN|\\bCICLI|\\bCICLOS\\b|\\bVELO|\\bSALOMON\\b|ON RUNNING|\\bNIKE\\b|ADIDAS|\\bPUMA\\b|\\bASICS\\b|LAUFSPORT|SKISHOP|SPORTGESCHAFT|' +
      'SPORTHAUS|SPORT ?SHOP|BUYCYCLE', null, SPORT, 'Sports gear', ''],
    ['BERGBAHN|SEILBAHN|GONDELBAHN|SESSELBAHN|SKILIFT|SKI ?PASS|REMONTEES|FUNIVI|\\bSKI\\b|SNOWBOARD|TITLIS|JUNGFRAUBAHN|PILATUS-?BAHN|' +
      'RIGI ?BAHN|MAGIC ?PASS|SNOWPASS|SKIVERLEIH|SKISCHULE|SKI SCHOOL|\\bMOUNTAINS\\b', null, SPORT, 'Ski & mountain', ''],
    ['KITE ?SCHOO|KITESCHULE|KITESURF|SURFSCHULE|SURF SCHOOL|TAUCHSCHULE|\\bDIVING\\b|DIVE CENT|SEGELSCHULE|REITSCHULE|TANZSCHULE|DANCE SCHOOL', null, SPORT, 'Lessons & courses', ''],
    ['FITNESS|\\bGYM\\b|MCFIT|\\bFITX\\b|JOHN REED|CLEVER ?FIT|BASEFIT|\\bKIESER\\b|HOLMES PLACE|URBAN SPORTS|CLASSPASS|EVERSPORTS|\\bYOGA\\b|' +
      'PILATES|CROSSFIT|BOULDER|KLETTERHALLE|CLIMBING|HALLENBAD|FREIBAD|STRANDBAD|SEEBAD|SCHWIMMBAD|\\bBADI\\b|PISCINE|PISCINA|SWIMMING|' +
      '\\bPADEL|\\bTENNIS|SQUASH|BADMINTON|PLAYTOMIC|\\bSAUNA\\b|\\bTHERME\\b|THERMALBAD|EISBAHN|GOLFCLUB|GOLF CLUB', null, SPORT, 'Gym, pool & courts', ''],

    // ---- leisure
    ['TICKETCORNER|TICKETMASTER|EVENTIM|EVENTFROG|EVENTBRITE|TICKETINO|SEE ?TICKETS|STARTICKET|TICKETSWAP|KONZERT|CONCERT|FESTIVAL|' +
      'OPEN ?AIR|VERANSTALT|TICKETIO|THEATER|THEATRE|OPERNHAUS|SCHAUSPIELHAUS|TONHALLE|PHILHARMONI|KABARETT|\\bCOMEDY|\\bZIRKUS|\\bCIRCUS', null, FUN, 'Concerts & events', ''],
    ['\\bKINO\\b|\\bKINOS\\b|CINEMA|\\bKITAG\\b|\\bPATHE\\b|CINEPLEX|CINESTAR|CINEMAXX|\\bIMAX\\b', null, FUN, 'Cinema', ''],
    ['MUSEUM|\\bMUSEE\\b|\\bMUSEO\\b|KUNSTHAUS|KUNSTHALLE|\\bZOO\\b|TIERPARK|AQUARIUM|BOTANISCH|SIGHTSEEING|STADTFUHRUNG|GUIDED TOUR|' +
      'GETYOURGUIDE|\\bVIATOR\\b|TIQETS|\\bKLOOK\\b|EUROPA-?PARK|DISNEYLAND|FREIZEITPARK|THEME PARK|LEGOLAND|SCHIFFFAHRT|SCHIFFAHRT|' +
      '\\bFERRY\\b|\\bFERRIES\\b|\\bFAHRE\\b|TRAGHETT|BOAT TOUR|RAILAWAY', null, FUN, 'Sights & excursions', ''],
    ['STEAM ?GAMES|STEAMPOWERED|PLAYSTATION|NINTENDO|\\bXBOX\\b|EPIC GAMES|BILLARD|BILLIARD|BOWLING|MINIGOLF|ESCAPE ?ROOM|LASER ?TAG|' +
      'KARTBAHN|KARTING|SPIELWAREN|\\bCASINO\\b|SWISSLOS|\\bLOTTO\\b', null, FUN, 'Games', ''],
    ['BUCHHANDLUNG|BOOKSHOP|BOOKSTORE|LIBRERIA|LIBRAIRIE|ORELL FUSSLI|ORELL FUESSLI|\\bTHALIA\\b|HUGENDUBEL|EX LIBRIS|\\bPAYOT\\b|WATERSTONES',
      null, FUN, 'Records & books', ''],

    // ---- phone, streaming, software
    ['SWISSCOM|\\bSUNRISE\\b|SALT MOBILE|SALT\\.CH|\\bYALLO\\b|\\bWINGO\\b|\\bUPC\\b|QUICKLINE|INIT7|M-?BUDGET MOBILE|COOP MOBILE|LEBARA|' +
      'LYCAMOBILE|\\bSWYPE\\b|\\bTELEKOM\\b|VODAFONE|\\bO2\\b|TELEFONICA|1&1|1UND1|CONGSTAR|FRAENK|KLARMOBIL|A1 ?TELEKOM|\\bSFR\\b|BOUYGUES|' +
      'FREE MOBILE|WINDTRE|\\bILIAD\\b|MOVISTAR|GIFFGAFF|T-MOBILE|VERIZON|AT&T|MOBILFUNK|HANDYABO|ALDI ?TALK|LIDL CONNECT', null, SUBS, 'Mobile & internet', 'f'],
    ['NETFLIX|SPOTIFY|DISNEY ?(PLUS|\\+)|YOUTUBE ?PREMIUM|PRIME VIDEO|AMAZON PRIME|AMZN PRIME|\\bDAZN\\b|ZATTOO|PARAMOUNT\\+|\\bHBO\\b|' +
      'CRUNCHYROLL|AUDIBLE|DEEZER|\\bTIDAL\\b|SOUNDCLOUD|\\bTWITCH\\b|APPLE MUSIC|APPLE TV', null, SUBS, 'Streaming', 'fo'],
    ['\\bNZZ\\b|ZURCHER ZEITUNG|ZUERCHER ZEITUNG|TAGES-?ANZEIGER|TAMEDIA|RINGIER|REPUBLIK MAGAZIN|\\bSPIEGEL\\b|ZEIT ONLINE|\\bDIE ZEIT\\b|' +
      'SUDDEUTSCHE|SUEDDEUTSCHE|NEW YORK TIMES|NYTIMES|ECONOMIST|FINANCIAL TIMES|\\bGUARDIAN\\b|SUBSTACK|\\bPATREON\\b', null, SUBS, 'News & media', 'fo'],
    ['APPLE\\.COM|ITUNES|^APPLE$|APPLE SERVICES|GOOGLE ?\\*|GOOGLE (ONE|STORAGE|PLAY|WORKSPACE|CLOUD)|MICROSOFT|\\bMSFT\\b|OFFICE ?365|' +
      '\\bADOBE\\b|DROPBOX|ICLOUD|OPENAI|CHATGPT|ANTHROPIC|CLAUDE\\.AI|GITHUB|\\bNOTION\\b|\\bCANVA\\b|\\bFIGMA\\b|\\bSLACK\\b|ZOOM\\.US|' +
      'LINKEDIN|GODADDY|NAMECHEAP|HOSTPOINT|INFOMANIAK|HETZNER|DIGITALOCEAN|AMAZON WEB SERVICES|\\bAWS\\b|CLOUDFLARE|\\bWIX\\b|' +
      'SQUARESPACE|MAILCHIMP|MAILJET|1PASSWORD|NORDVPN|EXPRESSVPN|\\bPROTON\\b|\\bSTRAVA\\b|\\bKOMOOT\\b|DUOLINGO|HEADSPACE|\\bTINDER\\b|' +
      '\\bBUMBLE\\b|PARSHIP|JETBRAINS|PADDLE\\.(NET|COM)', null, SUBS, 'Software & memberships', 'fo'],

    // ---- shopping
    ['AMZN|AMAZON', 'Amazon', SHOP, 'Online shops', 'o'],
    ['ALIEXPRESS|ALIPAY', 'AliExpress', SHOP, 'Online shops', 'o'],
    ['\\bTEMU\\b|\\bSHEIN\\b|\\bEBAY\\b|RICARDO\\.CH|\\bRICARDO\\b|TUTTI\\.CH|ANIBIS|\\bETSY\\b|ZOOPLUS|VENOVA|\\bVINTED\\b|KLEINANZEIGEN|' +
      'WILLHABEN|BOL\\.COM|\\bALLEGRO\\b|CDISCOUNT|\\bOTTO\\.DE', null, SHOP, 'Online shops', 'o'],
    ['DIGITEC|GALAXUS', 'Digitec Galaxus', SHOP, 'Electronics & home', 'o'],
    ['BRACK\\.CH|\\bBRACK\\b|MICROSPOT|MEDIA ?MARKT|\\bSATURN\\b|INTERDISCOUNT|\\bFUST\\b|MELECTRONICS|\\bCONRAD\\b|APPLE STORE|\\bFNAC\\b|' +
      '\\bDARTY\\b|\\bCURRYS\\b|BEST BUY|\\bDYSON\\b|\\bMIELE\\b|NESPRESSO|\\bBOSE\\b|\\bSONOS\\b', null, SHOP, 'Electronics & home', ''],
    ['\\bIKEA\\b', 'IKEA', SHOP, 'Home & DIY', ''],
    ['\\bOBI\\b|HORNBACH|\\bBAUHAUS\\b|^JUMBO\\b|DO IT ?\\+? ?GARDEN|\\bLANDI\\b|\\bTOOM\\b|HAGEBAU|BAUMARKT|LEROY MERLIN|\\bBRICO|CASTORAMA|' +
      '\\bJYSK\\b|\\bMOBEL|\\bMOEBEL|\\bPFISTER\\b|\\bMICASA\\b|\\bINTERIO\\b|CONFORAMA|XXXLUTZ|WESTWING|HOME24|ZARA HOME|MAISONS DU MONDE|' +
      'GARTNEREI|GAERTNEREI|GARTENCENTER|\\bBLUMEN|FLEUROP|FLORIST', null, SHOP, 'Home & DIY', ''],
    ['\\bMANOR\\b|\\bGLOBUS\\b|JELMOLI|GALERIA|KARSTADT|KAUFHOF|EL CORTE INGLES|BREUNINGER|\\bLOEB\\b|HARRODS|SELFRIDGES|LAFAYETTE|RINASCENTE',
      null, SHOP, 'Department stores', ''],
    ['ZALANDO', 'Zalando', SHOP, 'Clothing & accessories', 'o'],
    ['\\bH&M\\b|H ?& ?M HENNES|\\bZARA\\b|ABOUT ?YOU|\\bC&A\\b|UNIQLO|\\bMANGO\\b|PRIMARK|\\bPKZ\\b|PEEK ?& ?CLOPPENBURG|\\bESPRIT\\b|TOM TAILOR|' +
      'S\\.OLIVER|JACK ?& ?JONES|\\bLEVI\'?S|TOMMY HILFIGER|CALVIN KLEIN|HUGO BOSS|RALPH LAUREN|MASSIMO DUTTI|PULL ?& ?BEAR|BERSHKA|' +
      'CALZEDONIA|INTIMISSIMI|DOSENBACH|DEICHMANN|\\bSNIPES\\b|\\bASOS\\b|BESTSECRET|OTRIUM|\\bKIK\\b|TK ?MAXX|\\bTAKKO\\b|NEW YORKER|' +
      'STOCKX', null, SHOP, 'Clothing & accessories', ''],
    ['FRESSNAPF|QUALIPET|TIERBEDARF|TIERARZT|VETERIN', null, SHOP, 'Pets', ''],
    ['FLYING TIGER|\\bTEDI\\b|WOOLWORTH|\\bOTTO\'?S\\b|SWAROVSKI|\\bPANDORA\\b|PAPETERIE|SCHREIBWAREN|OFFICE WORLD|MCPAPER', null, SHOP, 'Other shops', ''],

    // ---- personal care
    ['FRISEUR|FRISOR|FRISOER|COIFFEUR|COIFFURE|\\bHAIR|BARBER|BARBIER|PARRUCCH|PELUQUER', null, CARE, 'Hairdresser', ''],
    ['DM-?DROGERIE|\\bDM DROGERIE|ROSSMANN|^MULLER$|^MUELLER$|MULLER (DROGERIE|HANDELS)|DROGERIE|DROGUERIE|\\bBUDNI|\\bDOUGLAS\\b|SEPHORA|' +
      'MARIONNAUD|PARFUMERIE|PARFUM|KOSMETIK|COSMETIC|NAGELSTUDIO|\\bNAILS?\\b|\\bBEAUTY|L\'OCCITANE|\\bRITUALS\\b|THE BODY SHOP|\\bLUSH\\b',
      null, CARE, 'Drugstore & cosmetics', ''],
    ['WASCHEREI|WAESCHEREI|LAUNDRY|TEXTILREINIGUNG|DRY CLEAN|LAVANDERIA', null, CARE, 'Laundry & cleaning', ''],

    // ---- rent and utilities
    ['MIETZINS|\\bMIETE\\b|\\bLOYER\\b|HAUSVERWALTUNG|LIEGENSCHAFT|IMMOBILIEN|\\bWINCASA\\b|\\bLIVIT\\b|\\bPRIVERA\\b|WOHNBAUGENOSSENSCHAFT|' +
      'BAUGENOSSENSCHAFT|VONOVIA|DEUTSCHE WOHNEN|\\bRENT\\b(?! A\\b)', null, RENT, 'Rent', 'f'],
    ['ELEKTRIZIT|\\bEWZ\\b|\\bEKZ\\b|BKW ENERGIE|STADTWERKE|INDUSTRIELLE WERKE|ENERGIE WASSER|VATTENFALL|\\bE\\.ON\\b|RHEINENERGIE|\\bSTROM\\b|' +
      'GASWERK|FERNWARME|FERNWAERME|WASSERVERSORGUNG|KEHRICHT|ENTSORGUNG', null, RENT, 'Electricity', 'f'],

    // ---- fees and taxes
    ['STEUERAMT|STEUERVERWALTUNG|FINANZAMT|\\bSTEUERN\\b|\\bESTV\\b|BUNDESSTEUER|GEMEINDESTEUER|TAX OFFICE|\\bHMRC\\b|\\bIMPOTS\\b|' +
      'AGENZIA ENTRATE|AGENCIA TRIBUTARIA|WEHRPFLICHTERSATZ', null, FEES, 'Taxes', ''],
    ['POST CH\\b|SCHWEIZERISCHE POST|SWISS POST|POSTSTELLE|POSTFILIALE|DEUTSCHE POST|\\bDHL\\b|\\bDPD\\b|\\bUPS\\b|\\bFEDEX\\b|\\bGLS\\b(?! ?(BANK|GEMEINSCHAFTSBANK))|' +
      'HERMES (VERSAND|PAKET|GERMANY)|LA POSTE|POSTE ITALIANE|\\bCORREOS\\b|ROYAL MAIL|\\bZOLL\\b|ZOLLAMT|\\bCUSTOMS\\b|\\bDOUANE\\b|' +
      'VERZOLLUNG|POSTONLINE|PAKETSHOP|PACKSTATION', null, FEES, 'Customs & postage', ''],
    ['EINWOHNER(KONTROLLE|AMT|DIENSTE)|KREISBURO|KREISBUERO|BURGERAMT|BUERGERAMT|PASSBURO|PASSBUERO|MIGRATIONSAMT|BETREIBUNGSAMT|' +
      'HANDELSREGISTER|NOTARIAT|\\bNOTAR\\b|GRUNDBUCH|GEMEINDEVERWALTUNG|GEMEINDEKASSE|STADTKASSE|STADTVERWALTUNG|\\bKONSULAT|BOTSCHAFT|' +
      '\\bEMBASSY|CONSULATE|\\bSERAFE\\b|RUNDFUNKBEITRAG|BEITRAGSSERVICE|EUMZUG|REGIERUNGSP|^STADT [A-Z]|^GEMEINDE [A-Z]', null, FEES, 'Admin fees', ''],
    ['^KANTON [A-Z]', null, FEES, 'Taxes', ''],
    ['KONTOFUHRUNG|KONTOFUEHRUNG|KONTOGEBUHR|KONTOGEBUEHR|JAHRESGEBUHR|JAHRESGEBUEHR|ANNUAL FEE|CARD FEE|KARTENGEBUHR|BANK FEE|\\bSPESEN\\b|' +
      'SOLLZINS|FOREIGN (TRANSACTION|EXCHANGE) FEE|AUSLANDSEINSATZ|ATM FEE|DIENSTLEISTUNGSPREIS', null, FEES, 'Bank & FX fees', ''],

    // ---- other
    ['BANCOMAT|GELDAUTOMAT|BARGELDBEZUG|BARBEZUG|CASH WITHDRAWAL|\\bATM\\b|\\bRETRAIT\\b|PRELIEVO|\\bCAJERO\\b|BARAUSZAHLUNG', null, OTHER, 'Cash withdrawals', ''],
    ['\\bSPENDE|DONATION|\\bWWF\\b|GREENPEACE|ROTES KREUZ|RED CROSS|UNICEF|\\bCARITAS\\b|HEILSARMEE|ARZTE OHNE GRENZEN|AERZTE OHNE GRENZEN|' +
      'AMNESTY|PRO JUVENTUTE|\\bREGA\\b|WIKIMEDIA|GOFUNDME', null, OTHER, 'Donations', ''],
    ['UNIVERSITAT|UNIVERSITAET|HOCHSCHULE|SEMESTERGEB|STUDIENGEB|\\bTUITION|\\bUDEMY\\b|COURSERA|SKILLSHARE|MASTERCLASS|SPRACHSCHULE|' +
      'KLUBSCHULE|VOLKSHOCHSCHULE|FAHRSCHULE|WEITERBILDUNG|KURSGELD', null, OTHER, 'Courses', ''],

    // ---- words that say what a place is, checked last
    ['HOTEL|\\bHOSTEL\\b|\\bHOSTAL\\b|GUEST ?HOUSE|\\bRESORT\\b|\\bLODGE\\b|\\bMOTEL\\b|\\bALBERGO\\b|POUSADA|MARRIOTT|\\bHILTON\\b|\\bHYATT\\b|' +
      '\\bACCOR\\b|\\bIBIS\\b|NOVOTEL|MERCURE|RADISSON|SHERATON|HOLIDAY INN|BEST WESTERN|MOTEL ONE|CITIZENM|JUGENDHERBERGE|YOUTH HOSTEL|' +
      '\\bCAMPING|FERIENWOHNUNG|\\bB&B\\b|HOSTEL|BUNGALOW|APARTMENTS|APARTAMENTOS|APPARTEMENT|\\bSUITES\\b|\\bINN\\b', null, TRAVEL, 'Accommodation', ''],
    ['AIRPORT|FLUGHAFEN|AEROPORT|AEROPUERTO|AEROPORTO', null, TRAVEL, 'Travel extras', ''],
    ['BACKEREI|BAECKEREI|BACKHAUS|BAKERY|BOULANGERIE|PANETTERIA|PASTICCERIA|PATISSERIE|CONDITOREI|KONDITOREI|CONFISERIE|GELATERIA|' +
      'GELATO|EISDIELE|EISCAFE|ICE ?CREAM|\\bCAFFE\\b|\\bCAFE|COFFEE|KAFFEE|ESPRESSO|TEA ?ROOM|RASTSTATTE|RASTSTAETTE', null, EAT, 'Cafés & snacks', ''],
    ['RESTAURANT|RISTORANTE|TRATTORIA|OSTERIA|PIZZERIA|\\bPIZZA|GASTHAUS|GASTHOF|GASTSTATTE|GASTSTAETTE|\\bGASTRO|WIRTSHAUS|BRAUHAUS|' +
      '\\bBEIZ\\b|TAVERNA|TABERNA|BISTRO|BRASSERIE|STEAKHOUSE|\\bGRILL\\b|SUSHI|\\bRAMEN\\b|\\bNOODLE|\\bCURRY\\b|\\bTAPAS\\b|CANTINA|KANTINE|' +
      '\\bMENSA\\b|BERGHAUS|BERGRESTAURANT|\\bHUTTE\\b|\\bHUETTE\\b|BUVETTE|BURGER|\\bDINER\\b|\\bKITCHEN\\b|\\bKUCHE\\b|\\bEATERY', null, EAT, 'Restaurants', ''],
    ['\\bSCHUHE|\\bSHOES\\b|\\bFASHION|\\bMODE\\b|BOUTIQUE|BEKLEIDUNG|\\bOUTLET\\b|SCHNEIDEREI', null, SHOP, 'Clothing & accessories', ''],
    ['\\bBAR\\b|\\bPUB\\b|BIERGARTEN|COCKTAIL|\\bLOUNGE\\b|WEINBAR|WINE ?BAR|IRISH|\\bTAVERN\\b|NIGHTCLUB|\\bDISCO|\\bKNEIPE|\\bBODEGA', null, EAT, 'Bars & nightlife', ''],
    // weak words, only when nothing above says what the place is: "Hotel am Markt" is a hotel, "Bar Sport" a bar,
    // "Hotel Messe" a hotel
    ['\\bMARKT\\b|\\bMARKET\\b|\\bMART\\b|\\bMERCADO\\b|\\bMERCATO\\b', null, GROC, 'Supermarkets', ''],
    ['BIKE|CYCLING|\\bSPORTS?$', null, SPORT, 'Sports gear', ''],
    ['\\bEVENTS?\\b|\\bMESSE\\b', null, FUN, 'Concerts & events', ''],
  ];

  // Every category and its subcategories, in the order shown in pickers.
  const TAXONOMY = [
    [RENT, ['Rent', 'Electricity']],
    [GROC, ['Supermarkets', 'Food specialties', 'Kiosks']],
    [EAT, ['Restaurants', 'Cafés & snacks', 'Bars & nightlife', 'Delivery & fast food']],
    [TRAVEL, ['Accommodation', 'Flights', 'Car rental', 'Travel extras']],
    [CAR, ['Fuel', 'Parking', 'Tolls & vignette', 'Service & repairs', 'Vehicle tax & permits', 'Traffic fines']],
    [TRANS, ['Public transport', 'Taxi & ride-hailing', 'Scooters & bikes']],
    [HEALTH, ['Health insurance', 'Other insurance', 'Doctors & dental', 'Pharmacy', 'Optician']],
    [SHOP, ['Online shops', 'Electronics & home', 'Home & DIY', 'Clothing & accessories', 'Department stores', 'Pets', 'Other shops']],
    [SPORT, ['Sports gear', 'Gym, pool & courts', 'Ski & mountain', 'Race entries', 'Lessons & courses']],
    [FUN, ['Concerts & events', 'Cinema', 'Sights & excursions', 'Games', 'Records & books']],
    [CARE, ['Hairdresser', 'Drugstore & cosmetics', 'Laundry & cleaning']],
    [SUBS, ['Mobile & internet', 'Streaming', 'News & media', 'Software & memberships']],
    [P2P, ['Twint to friends', 'Transfers to friends', 'PayPal to people', 'Gifts', 'Family']],
    [FEES, ['Bank & FX fees', 'Taxes', 'Admin fees', 'Customs & postage']],
    [OTHER, ['Unclassified', 'Cash withdrawals', 'Credit card bills', 'Donations', 'Courses']],
    [PAID, ['From friends', 'PayPal payouts', 'Refunds & payouts']],
  ];

  // Structural keywords (same text form as the rules).
  const WORDS = {
    pension: 'VORSORGESTIFTUNG|SAULE ?3A|SAEULE ?3A|\\b3A\\b|\\bVIAC\\b|\\bFRANKLY\\b|FINPENSION|FREIZUGIGKEIT|FREIZUEGIGKEIT|PILLAR ?3',
    invest: 'INTERACTIVE BROKERS|\\bIBKR\\b|SWISSQUOTE|TRADE REPUBLIC|SCALABLE CAPITAL|\\bDEGIRO\\b|\\bSAXO\\b|TRUE ?WEALTH|SELMA FINANCE|' +
      'FINDEPENDENT|INVESTMENT ACCOUNT|GELDMARKTFONDS|FLEXIBLE CASH|MONEY MARKET|SAVINGS VAULT|\\bVAULT\\b|WERTSCHRIFTEN|BITPANDA|' +
      'COINBASE|BINANCE|\\bKRAKEN\\b|\\bBITCOIN|\\bCRYPTO',
    wallet: '^REVOLUT\\b|REVOLUT\\*|REVOLUT BANK|^N26\\b|^WISE\\b|WISE PAYMENTS|TRANSFERWISE|^NEON\\b|^ZAK\\b|^YUH\\b|^CURVE\\b|^MONZO\\b|' +
      '^BUNQ\\b|^VIVID\\b|^SKRILL|^NETELLER|TWINT (AUFLAD|LOAD|TOP)',
    cardbill: 'AMERICAN EXPRESS|\\bAMEX\\b|SWISSCARD|\\bVISECA\\b|\\bCEMBRA\\b|CORNER ?(CARD|BANK)|UBS CARD|CARD CENTER|KREDITKARTE|' +
      'CREDIT CARD (PAYMENT|BILL)|BARCLAYCARD|MILES ?& ?MORE (CREDIT|KARTE)|ADVANZIA|TF BANK|HANSEATIC BANK|BONUSCARD|CERTO ?ONE|' +
      'ZAHLUNG AN KARTE|KARTENABRECHNUNG',
    salary: 'SALAR|SALAER|\\bLOHN\\b|LOHNZAHLUNG|\\bGEHALT\\b|\\bSALARY\\b|PAYROLL|\\bSALAIRE\\b|STIPENDIO|\\bNOMINA\\b|\\bWAGES\\b',
    interest: '\\bZINS|\\bINTEREST\\b|\\bINTERETS\\b',
    cardpaid: 'ZAHLUNG ERHALTEN|PAYMENT RECEIVED|ZAHLUNGSEINGANG|LASTSCHRIFT|DIRECT DEBIT|THANK YOU|BESTEN DANK|PAIEMENT RECU|\\bEINZUG\\b',
    owntopup: 'TOP-?UP BY|APPLE PAY TOP-?UP|GOOGLE PAY TOP-?UP|AUFLADUNG',
    company: '\\b(GMBH|AG|SA|SARL|LTD|LIMITED|INC|LLC|SL|SRL|SPA|BV|NV|KG|OHG|UG|EV|CO|COMPANY|STIFTUNG|VEREIN|GENOSSENSCHAFT|BANK|' +
      'VERSICHERUNG|FINANCE|SERVICES?|GROUP|HOLDING|PRAXIS|AMT)\\b|WWW\\.|\\.COM\\b|\\.CH\\b|\\.DE\\b|\\*|\\d{3}',
    online: 'PAYPAL|AMZN|AMAZON|BOOKING|AIRBNB|EVENTIM|TICKETMASTER|ZALANDO|ALIEXPRESS|\\bTEMU\\b|\\bSHEIN\\b|\\bEBAY\\b|DIGITEC|GALAXUS|' +
      'GODADDY|LINKEDIN|APPLE\\.COM|ITUNES|GOOGLE|NETFLIX|SPOTIFY|OPENAI|MICROSOFT|\\bADOBE\\b|^WWW\\.|\\.COM\\b|\\.CH\\b|\\.DE\\b|SHOPIFY|KLARNA',
  };

  // One name for a merchant's variants (matched on the merchant name, case ignored). Everything else is its own group.
  const GROUPS = [
    ['^booking\\.?com\\b|^bookingcom', 'Booking.com'], ['^coop\\b', 'Coop'], ['^migros\\b', 'Migros'], ['^denner\\b', 'Denner'],
    ['^lidl\\b', 'Lidl'], ['^aldi\\b', 'Aldi'], ['^rewe\\b', 'REWE'], ['^edeka\\b', 'Edeka'], ['^volg\\b', 'Volg'], ['^spar\\b', 'Spar'],
    ['^penny\\b', 'Penny'], ['^netto\\b', 'Netto'], ['^kaufland\\b', 'Kaufland'], ['^amazon\\b|^amzn\\b', 'Amazon'], ['^airbnb\\b', 'Airbnb'],
    ['^uber\\b', 'Uber'], ['^bolt\\b', 'Bolt'], ['^sbb\\b', 'SBB'], ['^ikea\\b', 'IKEA'], ['^zalando\\b', 'Zalando'], ['^h&m\\b', 'H&M'],
    ['^zara\\b', 'Zara'], ['^decathlon\\b', 'Decathlon'], ['^shell\\b', 'Shell'], ['^bp\\b', 'BP'], ['^avia\\b', 'Avia'], ['^esso\\b', 'Esso'],
    ['^aral\\b', 'Aral'], ['^agip\\b', 'Agip'], ['^eni\\b', 'Eni'], ['^socar\\b', 'Socar'], ['^tamoil\\b', 'Tamoil'],
    ['^total(energies)?\\b', 'TotalEnergies'], ["^mc ?donald'?s?\\b", "McDonald's"], ['^burger king\\b', 'Burger King'],
    ['^starbucks\\b', 'Starbucks'], ['^apple\\b', 'Apple'], ['^google\\b', 'Google'], ['^netflix\\b', 'Netflix'], ['^spotify\\b', 'Spotify'],
    ['^swisscom\\b', 'Swisscom'], ['^sunrise\\b', 'Sunrise'], ['^db\\b|^deutsche bahn\\b', 'Deutsche Bahn'], ['^lufthansa\\b', 'Lufthansa'],
    ['^easyjet\\b', 'easyJet'], ['^ryanair\\b', 'Ryanair'], ['^eurowings\\b', 'Eurowings'], ['^digitec\\b|^galaxus\\b', 'Digitec Galaxus'],
    ['^media ?markt\\b', 'MediaMarkt'], ['^interdiscount\\b', 'Interdiscount'], ['^manor\\b', 'Manor'], ['^autogrill\\b', 'Autogrill'],
    ['^selecta\\b', 'Selecta'], ['^el corte ingl[eé]s\\b', 'El Corte Inglés'], ['^mercadona\\b', 'Mercadona'], ['^carrefour\\b', 'Carrefour'],
    ['^dm\\b|^dm-', 'dm'], ['^rossmann\\b', 'Rossmann'], ['^mediamarkt\\b', 'MediaMarkt'], ['^obi\\b', 'OBI'], ['^hornbach\\b', 'Hornbach'],
  ];

  // Which country a currency belongs to, for "where you spent it". EUR has no single country.
  const CUR_PLACE = {
    CHF: 'Switzerland', EUR: 'Euro area', GBP: 'United Kingdom', USD: 'USA', RON: 'Romania', HUF: 'Hungary', INR: 'India', PLN: 'Poland',
    CZK: 'Czechia', SEK: 'Sweden', NOK: 'Norway', DKK: 'Denmark', TRY: 'Türkiye', THB: 'Thailand', JPY: 'Japan', CNY: 'China', AUD: 'Australia',
    CAD: 'Canada', BRL: 'Brazil', MXN: 'Mexico', IDR: 'Indonesia', AED: 'United Arab Emirates', SAR: 'Saudi Arabia', BHD: 'Bahrain',
    PKR: 'Pakistan', ZAR: 'South Africa', SGD: 'Singapore', HKD: 'Hong Kong', KRW: 'South Korea', NZD: 'New Zealand', MAD: 'Morocco',
    EGP: 'Egypt', ISK: 'Iceland', BGN: 'Bulgaria', HRK: 'Croatia', RSD: 'Serbia', VND: 'Vietnam', MYR: 'Malaysia', PHP: 'Philippines',
  };

  const R = { RULES, TAXONOMY, WORDS, GROUPS, CUR_PLACE, CATS: { RENT, GROC, EAT, TRAVEL, CAR, TRANS, HEALTH, SHOP, SPORT, FUN, CARE, SUBS, P2P, FEES, OTHER, PAID } };
  if (typeof module !== 'undefined' && module.exports) module.exports = R; else root.FinRules = R;
})(typeof self !== 'undefined' ? self : this);
