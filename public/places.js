// Home Towns questions: places the family comes from. Same format as eras.js: { q, a, wrong: [3 wrong answers] }.
// `who` is read aloud before the question, so don't give an answer away in it.
(function (root) {
const PLACES = [
  {
    id: 'atlanta', icon: '🏙️', label: 'Atlanta, Georgia', who: 'Atlanta crew, show off!',
    questions: [
      { q: 'Which soft drink was invented in Atlanta in 1886?', a: 'Coca-Cola', wrong: ['Pepsi', 'Dr Pepper', 'Sprite'] },
      { q: 'Which fruit is on Georgia license plates and in dozens of Atlanta street names?', a: 'Peach', wrong: ['Orange', 'Apple', 'Cherry'] },
      { q: 'In which year did Atlanta host the Summer Olympics?', a: '1996', wrong: ['1984', '1992', '2000'] },
      { q: 'Which civil rights leader was born in Atlanta?', a: 'Martin Luther King Jr.', wrong: ['Rosa Parks', 'Malcolm X', 'Frederick Douglass'] },
      { q: "What is Atlanta's baseball team called?", a: 'Braves', wrong: ['Falcons', 'Hawks', 'Marlins'] },
      { q: 'Which classic movie shows Atlanta during the Civil War?', a: 'Gone with the Wind', wrong: ['Casablanca', 'Citizen Kane', "It's a Wonderful Life"] },
      { q: 'What is the biggest kind of fish at the Georgia Aquarium?', a: 'Whale shark', wrong: ['Great white shark', 'Bluefin tuna', 'Goldfish'] },
      { q: 'Which breakfast restaurant with a yellow sign started near Atlanta?', a: 'Waffle House', wrong: ['IHOP', "Denny's", 'Cracker Barrel'] },
    ],
  },
  {
    id: 'nashville', icon: '🎸', label: 'Nashville, Tennessee', who: 'Nashville crew, your turn!',
    questions: [
      { q: "What is Nashville's nickname?", a: 'Music City', wrong: ['Motor City', 'Windy City', 'Sin City'] },
      { q: 'Which famous country music show has been on Nashville radio since 1925?', a: 'Grand Ole Opry', wrong: ['American Bandstand', 'Hee Haw', 'Soul Train'] },
      { q: 'Which spicy dish is Nashville famous for?', a: 'Hot chicken', wrong: ['Chili dogs', 'Gumbo', 'Buffalo wings'] },
      { q: 'Nashville has a full-size copy of which ancient Greek building?', a: 'The Parthenon', wrong: ['The Colosseum', 'The Pyramids', 'The Pantheon'] },
      { q: 'Which singer has her own theme park in Tennessee?', a: 'Dolly Parton', wrong: ['Reba McEntire', 'Taylor Swift', 'Shania Twain'] },
      { q: 'Which river runs through downtown Nashville?', a: 'Cumberland River', wrong: ['Mississippi River', 'Hudson River', 'Colorado River'] },
      { q: "Elvis Presley's home, Graceland, is in which Tennessee city?", a: 'Memphis', wrong: ['Nashville', 'Knoxville', 'Chattanooga'] },
      { q: "What is Nashville's ice hockey team called?", a: 'Predators', wrong: ['Titans', 'Grizzlies', 'Penguins'] },
    ],
  },
  {
    id: 'pensacola', icon: '🏖️', label: 'Pensacola, Florida', who: 'Pensacola crew, dive in!',
    questions: [
      { q: 'Which Navy jet team is based in Pensacola?', a: 'Blue Angels', wrong: ['Thunderbirds', 'Red Arrows', 'Top Guns'] },
      { q: "What makes Pensacola's beaches so white?", a: 'Quartz sand', wrong: ['Salt', 'Crushed coral', 'Seagulls'] },
      { q: 'Pensacola is right next to which other state?', a: 'Alabama', wrong: ['Georgia', 'Mississippi', 'Louisiana'] },
      { q: "Pensacola is known as the 'City of Five' what?", a: 'Flags', wrong: ['Bridges', 'Beaches', 'Pirates'] },
      { q: 'What is the capital of Florida?', a: 'Tallahassee', wrong: ['Miami', 'Orlando', 'Jacksonville'] },
      { q: "What is Florida's nickname?", a: 'The Sunshine State', wrong: ['The Golden State', 'The Lone Star State', 'The Garden State'] },
      { q: 'Which big theme park opened in Florida in 1971?', a: 'Walt Disney World', wrong: ['Disneyland', 'Legoland', 'Six Flags'] },
      { q: 'Which big reptile might you meet in a Florida pond?', a: 'Alligator', wrong: ['Komodo dragon', 'Triceratops', 'King cobra'] },
    ],
  },
  {
    id: 'mississippi', icon: '🛶', label: 'Mississippi', who: 'Mississippi fans, step up!',
    questions: [
      { q: 'What is the capital of Mississippi?', a: 'Jackson', wrong: ['Biloxi', 'Tupelo', 'Oxford'] },
      { q: 'Which rock and roll star was born in Tupelo, Mississippi?', a: 'Elvis Presley', wrong: ['Chuck Berry', 'Buddy Holly', 'Johnny Cash'] },
      { q: 'Which kind of music grew up in the Mississippi Delta?', a: 'The blues', wrong: ['Disco', 'Salsa', 'Techno'] },
      { q: 'What is the main flavor of Mississippi mud pie?', a: 'Chocolate', wrong: ['Lemon', 'Pumpkin', 'Actual mud'] },
      { q: "How many times is the letter S in the word 'Mississippi'?", a: '4', wrong: ['2', '3', '5'] },
      { q: "What is Mississippi's state flower?", a: 'Magnolia', wrong: ['Sunflower', 'Tulip', 'Bluebonnet'] },
      { q: 'In which state does the Mississippi River begin?', a: 'Minnesota', wrong: ['Mississippi', 'Missouri', 'Louisiana'] },
      { q: 'Which TV host was born in Mississippi?', a: 'Oprah Winfrey', wrong: ['Ellen DeGeneres', 'Jay Leno', 'David Letterman'] },
    ],
  },
  {
    id: 'newyork', icon: '🗽', label: 'New York', who: 'New Yorkers, no shouting!',
    questions: [
      { q: 'Which country gave America the Statue of Liberty?', a: 'France', wrong: ['England', 'Italy', 'Spain'] },
      { q: 'How many boroughs does New York City have?', a: '5', wrong: ['3', '7', '10'] },
      { q: 'What fruit is New York City named after in its nickname?', a: 'Apple', wrong: ['Orange', 'Pear', 'Banana'] },
      { q: 'Which huge park is in the middle of Manhattan?', a: 'Central Park', wrong: ['Hyde Park', 'Golden Gate Park', 'Jurassic Park'] },
      { q: "Where does the ball drop on New Year's Eve?", a: 'Times Square', wrong: ['Wall Street', 'Coney Island', 'Yankee Stadium'] },
      { q: 'What is the capital of New York State?', a: 'Albany', wrong: ['New York City', 'Buffalo', 'Syracuse'] },
      { q: 'Where in New York can you ice skate beside a giant Christmas tree?', a: 'Rockefeller Center', wrong: ['Ellis Island', 'Grand Central', 'The Brooklyn Bridge'] },
      { q: 'Which building did King Kong climb in the original 1933 movie?', a: 'Empire State Building', wrong: ['Chrysler Building', 'Eiffel Tower', 'Statue of Liberty'] },
    ],
  },
  {
    id: 'la', icon: '🌴', label: 'Los Angeles', who: 'Time to shine, L.A.!',
    questions: [
      { q: "What does 'Los Angeles' mean in Spanish?", a: 'The angels', wrong: ['The stars', 'The beaches', 'The traffic'] },
      { q: 'What does the giant white sign on the hills above Los Angeles say?', a: 'Hollywood', wrong: ['Welcome', 'California', 'Beverly Hills'] },
      { q: 'What shape are the plaques on the Hollywood Walk of Fame?', a: 'Stars', wrong: ['Hearts', 'Circles', 'Diamonds'] },
      { q: 'Magic Johnson and Kobe Bryant played for which Los Angeles team?', a: 'Lakers', wrong: ['Clippers', 'Dodgers', 'Rams'] },
      { q: 'Which ocean do you swim in at the beach in Los Angeles?', a: 'Pacific', wrong: ['Atlantic', 'Indian', 'Arctic'] },
      { q: 'Which theme park opened near Los Angeles in 1955?', a: 'Disneyland', wrong: ['Universal Studios', 'SeaWorld', 'Epcot'] },
      { q: 'At La Brea in Los Angeles, what did Ice Age animals get stuck in?', a: 'Tar', wrong: ['Ice', 'Lava', 'Traffic'] },
      { q: "Route 66 ends at the beach near Los Angeles. In which city did it start?", a: 'Chicago', wrong: ['New York', 'Dallas', 'Atlanta'] },
    ],
  },
  {
    id: 'china', icon: '🐼', label: 'China', who: 'China experts, this is yours!',
    questions: [
      { q: 'What is the capital of China?', a: 'Beijing', wrong: ['Shanghai', 'Hong Kong', 'Guangzhou'] },
      { q: 'What is the longest river in China?', a: 'Yangtze River', wrong: ['Yellow River', 'Pearl River', 'Ganges River'] },
      { q: "What are the thousands of life-size soldiers found near Xi'an made of?", a: 'Clay', wrong: ['Gold', 'Jade', 'Chocolate'] },
      { q: 'Most wild giant pandas live in which part of China?', a: 'Sichuan', wrong: ['Hainan', 'Shanghai', 'Tibet'] },
      { q: 'What is inside the red envelopes at Chinese New Year?', a: 'Money', wrong: ['Candy', 'Tea', 'Homework'] },
      { q: 'What is the old palace in the middle of Beijing called?', a: 'The Forbidden City', wrong: ['The Summer Castle', 'The Jade Temple', 'The Hidden Fortress'] },
      { q: 'China is about as wide as the USA. How many time zones does it have?', a: '1', wrong: ['3', '4', '6'] },
      { q: 'Which Chinese city is famous for its skyline and the pointy Oriental Pearl Tower?', a: 'Shanghai', wrong: ['Beijing', 'Chengdu', "Xi'an"] },
    ],
  },
];
if (typeof module === 'object' && module.exports) module.exports = PLACES;
else root.XG_PLACES = PLACES;
})(typeof self !== 'undefined' ? self : this);
