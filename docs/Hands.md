# Windscar · Rider’s free hand

The index leads the open hand. The little finger leads the fold. In first person, watch the gap between the thumb and index as the wrist crosses the lower left of the screen.

| Action | What to look for |
| --- | --- |
| Ready and sprint | The last two fingers hang lower. The hand gathers on the backswing and relaxes as the arm comes forward. |
| Cut and reverse grip | A normal draw extends the index. Press R to see the fingers cup under the crossing arm and reopen as the left wrist moves forward. |
| Guard and parry | The fingers stay slightly curved in guard. An anticipated blade crossing draws the thumb inward and tightens the outer fingers. A feint can also trigger this response. |
| Roll and landing | The fingertips tuck toward the palm. The thumb stays outside the index. The fingers spread on landing, with a little more extension in the shorter little finger. |

[The finger driver](../src/fighters/digits.ts) sets nine local rotations from the same pose, running motion and simulation time in both views. Each finger follows a different part of the same movement. The middle joints start to curl before the knuckles. The driver keeps no frame history and leaves the wrists, weapon and glove geometry unchanged. [The fall animation](../src/fighters/fall.ts) takes over when the rider dies.

## Visual references

- [Varghese and colleagues, resting hand photographs in Figure 1](https://www.jcdr.net/ReadXMLFile.aspx?id=13677) show how the fingertips curl by different amounts. The rider keeps the index freer than the ring and little fingers.
- [Chelsea and Westminster Hospital, thumb opposition photographs on page 2](https://www.chelwest.nhs.uk/services/therapy-services/hand-therapy/links/thumb-active-exercises.pdf#page=2) show the thumb turning toward successive fingertips. The glove has one thumb pivot, so the animation combines inward rotation and roll to suggest that movement.

The timing and joint angles are original animation choices. Run `node_modules/.bin/tsx --test tests/digits.test.ts` from the game directory. [The tests](../tests/digits.test.ts) compare the two rigs during an intercept and track fingertip spacing through a roll. The landing check measures the pads relative to the palm. Actual ground contact depends on the arm and body pose.
