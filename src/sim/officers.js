// Who holds an office when the dated lists in data/settlements.json do not say. These people are invented:
// each town has its own, a new one comes out every few years, and nothing is drawn from the world's dice.
import { PORTS } from './content.js';

const TERM = 6, AT = new Map(PORTS.map((p, i) => [p.id, i])); // years in the chair, if nobody complains to Madrid
const NAMES = {
  Spain: [['Don Alonso', 'Don Baltasar', 'Don Cristóbal', 'Don Diego', 'Don Esteban', 'Don Fernando', 'Don Gaspar', 'Don Íñigo', 'Don Jerónimo', 'Don Lope', 'Don Martín'], ['de Arce', 'de Balmaseda', 'Carrillo', 'de Escobedo', 'de Fuenmayor', 'Gallardo', 'de Herrera', 'de Ibarra', 'de Lezcano', 'Maldonado', 'de Navarrete', 'de Olmedo', 'Pacheco', 'de Quintana', 'de Robles', 'Salcedo', 'de Tapia', 'de Urrutia', 'de Vargas', 'Zapata', 'de Aguirre', 'de Bustamante', 'de Cepeda', 'Dávalos', 'de Mendieta', 'Osorio', 'de Peralta', 'de Rojas', 'de Solís']],
  England: [['Captain John', 'Colonel Edward', 'Captain Richard', 'Colonel Thomas', 'Captain Robert', 'Major William', 'Captain Giles'], ['Ashcombe', 'Barrow', 'Colville', 'Dacre', 'Fenwick', 'Hallam', 'Kerslake', 'Lydgate', 'Merrow', 'Penhallow', 'Rudd', 'Selwyn', 'Thursby', 'Wraxall', 'Yeo', 'Harcott', 'Maunder']],
  France: [['Sieur', 'Chevalier', 'Capitaine', 'Marquis', 'Vicomte'], ['de Beaumanoir', 'de Chantelou', 'd’Estrac', 'de Fontbrune', 'de Grandval', 'de La Rivière', 'de Montbrun', 'de Pontcarré', 'de Rochefer', 'de Saint-Aubin', 'de Tréville', 'de Villedieu', 'de Kerouan']],
  Netherlands: [['Adriaen', 'Cornelis', 'Dirck', 'Gerrit', 'Hendrick', 'Jan', 'Willem'], ['van Alphen', 'Bakker', 'van Doorn', 'de Graeff', 'van Heemskerk', 'Kloek', 'van der Meulen', 'Reael', 'Schouten', 'van Uytrecht', 'de Wael']],
  Pirate: [['Captain Ezekiel', 'Quartermaster', 'Captain Josiah', 'One-Eyed', 'Captain Barnaby', 'Old', 'Long Tom'], ['Skerry', 'Pike', 'Garrow', 'Tully', 'Crake', 'Doggett', 'Hask', 'Mullion', 'Sprague', 'Vickers', 'Wharram']],
  mission: [['Fray Agustín', 'Fray Bernardo', 'Fray Domingo', 'Fray Esteban', 'Fray Juan', 'Fray Mateo', 'Fray Tomás'], ['de la Cruz', 'de los Ángeles', 'de San José', 'de Zamora', 'de Santa María', 'de Jaén', 'de la Asunción', 'de Écija', 'de Trujillo', 'de San Diego', 'de Cáceres']],
};
/** The holder of a crown's office at a place in that year. */
export function officer(id, owner, y, stage = 'colony') {
  const [first, last] = NAMES[stage === 'mission' ? 'mission' : owner] || NAMES.Pirate, i = Math.max(0, AT.get(id) ?? 0), term = Math.floor((y + (i * 5) % TERM) / TERM);
  return `${first[(i * 3 + term * 2) % first.length]} ${last[(i + term * 7) % last.length]}`;
}
