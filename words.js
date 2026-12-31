// The word lists. Add, remove or move anything you like: comma separated.
const list = s => s.split(',').map(w => w.trim().replace(/\s+/g, ' ')).filter(Boolean);

// Things you can simply draw
exports.easy = list(`
alarm clock, ambulance, anchor, ant, apple pie, armchair, astronaut, avocado, axe, baboon, backpack, bakery, balcony, bandage, barbecue, basketball,
bat, bathtub, beard, beehive, belt, bicycle, binoculars, birdcage, blanket, blender, bow tie, bowling, brain, bridge, broccoli, bubble bath, bucket,
buffalo, burger, butterfly, button, cactus, calculator, camel, camera, campfire, candle, canoe, carrot, castle, caterpillar, ceiling fan, cello,
chain, cheese, cheetah, chess, chimney, chopsticks, clown, cobweb, coconut, coffee, computer mouse, corn, cow, crab, crocodile, crown, crutches,
cupcake, curtain, dartboard, desert, diamond, dice, dinosaur, dishwasher, doghouse, dolphin, domino, donkey, doorbell, doughnut, dragon, drill, drum
kit, duck, dustbin, eagle, earthquake, egg, elbow, elephant, elevator, envelope, eraser, eyebrow, falcon, farmer, feather, fence, fire engine,
fireworks, fishing rod, flamingo, flashlight, flip flops, flood, flute, fog, football, footprint, forest, fork, fountain, fox, fridge, frog, frying
pan, garage, garlic, ghost, giraffe, glue, goat, goldfish, golf, gorilla, grapes, grasshopper, guitar, gym, haircut, hammer, hamster, harp,
headphones, hedgehog, helicopter, helmet, high heels, hippo, honey, horseshoe, hospital, hot air balloon, hot dog, ice cream, iceberg, igloo, iron,
island, ivy, jacket, jellyfish, jigsaw, jungle, kangaroo, karate, ketchup, kettle, key, keyboard, king, kite, kiwi, knee, knight, koala, ladder,
ladybird, lasagne, laser, lawnmower, leaf, lemon, leopard, library, lighthouse, lightning, lion, lipstick, lizard, lobster, lollipop, lunchbox,
magnet, map, marshmallow, mask, mermaid, microphone, microscope, milkshake, mirror, moon, mosquito, motorbike, mountain, moustache, muscle, mushroom,
necklace, nest, newspaper, ninja, nose, notebook, nurse, octopus, oil, onion, ostrich, oven, owl, oyster, paintbrush, palm tree, pancake, panda, paper
plane, parachute, parrot, passport, peacock, peanut, pelican, penguin, piano, picnic, pigeon, pineapple, pirate, pizza, polar bear, popcorn, postman,
potato, puddle, pumpkin, puppet, puzzle, pyramid, rabbit, raccoon, radio, rainbow, rake, reindeer, rhino, ring, robot, rocket, rocking chair, roller
coaster, roof, rooster, rugby, ruler, safari, sailboat, sandcastle, sandwich, saxophone, scarecrow, scarf, scissors, scorpion, screwdriver, seagull,
seahorse, shadow, shark, sheep, shower, skateboard, skeleton, skunk, slide, sloth, slug, smoke, snail, snake, snowman, soap, sock, spaceship,
spaghetti, spider, sponge, squirrel, stapler, starfish, statue, submarine, suitcase, sunflower, sunglasses, surfboard, sushi, swan, swimming pool,
swing, sword, table tennis, taco, tattoo, taxi, teapot, telescope, tennis, tent, thermometer, thumb, tiger, toaster, toilet paper, tombstone,
toothbrush, tornado, tortoise, tractor, traffic light, trampoline, treasure chest, trombone, trophy, truck, tunnel, turkey, umbrella, unicorn, vacuum
cleaner, vampire, vase, violin, volcano, vulture, waffle, wallet, wasp, waterfall, watermelon, wedding, whale, wheelbarrow, wheelchair, whistle, wig,
windmill, witch, wizard, wolf, xylophone, yoyo, zebra, zip, zombie
`);

// Scenes, jobs and actions
exports.medium = list(`
air conditioner, airport, archery, babysitter, bagpipes, bald, ballerina, barcode, beatboxing, blackout, blindfold, body builder, bookworm, boomerang,
braces, breakdancing, bride, bulldozer, bungee jumping, bunk bed, burglar alarm, bus stop, butcher, campsite, candyfloss, cannon, car boot, car wash,
caravan, ceiling, chameleon, charades, cheerleader, chess champion, choir, circus, compass, concert, conveyor belt, corkscrew, crossword, customs
officer, dance floor, dandruff, daydream, delivery driver, dentist, detective, diving board, dog walker, double decker, drive through, driving test,
dungeon, earwax, eclipse, electric eel, escalator, exam, explosion, eye test, ferris wheel, fire escape, flat tyre, food fight, fortune teller,
funeral, garage sale, getaway car, glacier, goalkeeper, goosebumps, graduation, graveyard, gravity, hairdresser, hammock, handcuffs, handshake,
haunted house, hibernation, hiccup, hide and seek, high five, hitchhiker, homework, hopscotch, hourglass, hurricane, hyena, hypnotist, ice rink,
interview, invisible, itchy, jealous, jet ski, judge, juggler, jumping castle, karaoke, kennel, laundry, leftovers, lifeguard, load shedding, lost
luggage, lullaby, lumberjack, magician, mammoth, marathon, maze, meerkat, melting, metal detector, moonwalk, mousetrap, moving house, mummy,
newsreader, night shift, nightmare, oasis, optician, orchestra, origami, paper cut, paragliding, parallel parking, passport photo, periscope,
photobomb, photocopier, pickpocket, piggy bank, pillow fight, plank, plumber, porcupine, pothole, power line, press-up, prison break, queue,
quicksand, quilt, razor, recycling, red carpet, referee, remote control, revolving door, road trip, rollerblades, rowing, rush hour, sandstorm,
satellite, scoreboard, scuba diver, seasick, security camera, seesaw, selfie, shipwreck, shoelace, shopping trolley, ski lift, skydiving, sleeping
bag, sleepwalking, sneeze, snooze button, solar panel, spelling test, spin class, spring roll, staring contest, stethoscope, stuntman, sunburn, taste
test, termite, thief, tightrope, time machine, toothache, tour guide, traffic jam, trapdoor, treadmill, treehouse, tug of war, tumble dryer,
typewriter, unicycle, uniform, vending machine, ventriloquist, voting, waiting room, walkie talkie, warthog, washing machine, water slide,
weightlifter, whiplash, wind turbine, window shopping, wishing well, wrestling, wrong number, x-ray, yawn, yoga, zip line
`);

// Ideas, feelings and sayings
exports.hard = list(`
absent minded, ambition, anniversary, antisocial, applause, archaeologist, autopilot, autumn, awkward silence, back to square one, background noise,
bad hair day, bankrupt, bargain, beginner, best before date, black sheep, blind spot, boredom, brainstorm, bribe, bucket list, budget, butterflies in
stomach, career change, chain reaction, chemistry, claustrophobia, clickbait, cold feet, comfort zone, common sense, compromise, confidence,
conspiracy, copycat, couch potato, countdown, cramp, crowdfunding, curiosity, dark horse, deadline, deja vu, democracy, density, dress code, drought,
dry humour, early bird, echo, economy, elephant in the room, embarrassed, emergency exit, energy, erosion, evaporation, evolution, exaggerate,
expired, extinct, fake news, false alarm, fashion, fine print, first impression, first world problem, food chain, forgetful, freedom, freelancer,
friction, gossip, greedy, group project, growing pains, guilty, gut feeling, half price, head start, heartbreak, heirloom, homesick, hypocrite,
identity theft, imagination, impatient, impostor, inflation, inside joke, insomnia, instinct, insurance, jackpot, jet lag, karma, last minute, leap
year, letting go, life hack, limited edition, long distance, loophole, lost in translation, lucky charm, luxury, magnetic field, midlife crisis,
minimum wage, momentum, motivation, multitasking, mutiny, negotiate, nostalgia, notification, odd one out, off by heart, optical illusion,
overthinking, overtime, paradox, peer pressure, perfume, personal space, piece of cake, plan b, plot twist, poker face, pollution, population,
pressure, procrastination, promise, punchline, quality control, quarantine, rain check, recession, reflection, refund, regret, retirement, revenge,
reverse psychology, risk, road rage, rumour, sarcasm, savings, second hand, secret, seize the day, self control, shortcut, sixth sense, sleep
deprived, small talk, social battery, software update, sold out, speechless, spoiler, stage fright, stalemate, stress, sugar rush, supply and demand,
surge pricing, suspense, sustainable, symmetry, teamwork, temptation, terms and conditions, time flies, time zone, tip of the iceberg, tradition,
trust, turbulence, uninvited, unplugged, upgrade, vacuum, vicious circle, viral, warranty, white lie, wild goose chase, wishful thinking, work from
home, world record, writer's block, zero gravity
`);
